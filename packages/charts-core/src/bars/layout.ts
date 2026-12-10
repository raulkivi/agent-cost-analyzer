// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { GapMarker, Rect, Segment } from "../columns-over-time/layout.js";
import type { ScaleKit } from "../scale/contract.js";
import { scaleKit } from "../scale/scale-kit.js";
import { isIdle, maxOf, type Coverage } from "../value/datum.js";
import { UNKNOWN_TEXT } from "../value/words.js";
import type { BarsModel } from "./model.js";

// The geometry of a bars chart in abstract plot units: origin at the plot's
// top left, x growing right, rows top to bottom in the caller's order. A
// renderer adds its margins, paints and text; it computes no scale and no
// missing-data rule of its own (docs/plans/ledger-v2/charts-core.md §3.4).
// An HTML renderer takes `width` 100 and writes each x and width as a percent.

export interface BarsFrame {
  // The plot area's width, above 0 and at most 1e6.
  readonly width: number;
  // One row's height, default 24; its bar is `barHeight` tall and centered.
  readonly rowHeight?: number;
  // At most the row's height; default the row's height.
  readonly barHeight?: number;
  // "data" (default): ticks at 0 and the largest figure. "nice": round
  // ticks. "none": no ticks, for a chart that writes its figures at the bar.
  readonly axis?: "data" | "nice" | "none";
  // About this many ticks in "nice" mode; default 4.
  readonly tickCount?: number;
  // The domain spans at least this (today's bars never span less than 1).
  readonly minTop?: number;
  // A fixed top, for a share on a 0 to 100 scale; the figures never move it.
  readonly domainTop?: number;
  // Width of a partly known row's remainder marker; default 4, or half the
  // plot. When any row is partly known this much of the plot is kept free.
  readonly capWidth?: number;
  // Width of an unknown row's gap; default 8, or the plot.
  readonly gapWidth?: number;
  // A figure above 0 is never drawn narrower than this; default 0.
  readonly minBarWidth?: number;
}

interface SlotBase {
  readonly key: string;
  readonly index: number;
  // The row's whole strip of the plot: the click and hover target.
  readonly band: Rect;
}

export interface KnownBarSlot extends SlotBase {
  readonly kind: "known";
  readonly bar: Rect;
  readonly segments: readonly Segment[];
  readonly value: number;
  readonly idle: boolean;
  readonly estimated: boolean;
  readonly simulated: boolean;
}

export interface PartialBarSlot extends SlotBase {
  readonly kind: "partial";
  // The known part, from the left edge.
  readonly bar: Rect;
  readonly segments: readonly Segment[];
  // "More, amount unknown": a fixed-width marker at the bar's end.
  readonly remainder: Rect;
  readonly value: number;
  readonly coverage?: Coverage;
  readonly estimated: boolean;
  readonly simulated: boolean;
}

export interface UnknownBarSlot extends SlotBase {
  readonly kind: "unknown";
  // A fixed-width marker at the row's start: drawn, never left out.
  readonly gap: Rect;
  readonly reason: string;
  readonly coverage?: Coverage;
}

export type BarSlot = KnownBarSlot | PartialBarSlot | UnknownBarSlot;

export interface BarsLayout {
  readonly kind: "bars";
  readonly orientation: "horizontal";
  readonly width: number;
  readonly height: number;
  readonly domain: readonly [number, number];
  readonly ticks: readonly { readonly value: number; readonly x: number }[];
  // One per row, in the model's order.
  readonly slots: readonly BarSlot[];
  // One per unknown row: each row is its own line, so each says "unknown".
  readonly gaps: readonly GapMarker[];
  readonly referenceLines: readonly { readonly key: string; readonly label: string; readonly value: number; readonly x: number }[];
}

const MAX_EXTENT = 1e6;
const MAX_ROW = 1e4;
const MAX_TICKS = 20;
const MAX_TOP = 1e15;
// The smallest axis span the scale kit accepts (charts-core.md §6).
const MIN_SPAN = 1e-15;

function checkRange(value: number | undefined, what: string, min: number, max: number, { minExclusive = false, integer = false } = {}): void {
  if (value === undefined) return;
  const below = minExclusive ? !(value > min) : !(value >= min);
  if (!Number.isFinite(value) || below || value > max || (integer && !Number.isInteger(value))) {
    throw new RangeError(`${what} must be ${integer ? "an integer " : ""}${minExclusive ? "above" : "from"} ${min} ${minExclusive ? "and at most" : "to"} ${max}, got ${value}`);
  }
}

// Every bound is checked before any arithmetic on the frame.
function checkFrame(frame: BarsFrame): void {
  checkRange(frame.width, "width", 0, MAX_EXTENT, { minExclusive: true });
  checkRange(frame.rowHeight, "rowHeight", 0, MAX_ROW, { minExclusive: true });
  checkRange(frame.barHeight, "barHeight", 0, frame.rowHeight ?? DEFAULT_ROW, { minExclusive: true });
  checkRange(frame.tickCount, "tickCount", 0, MAX_TICKS, { integer: true });
  checkRange(frame.minTop, "minTop", 0, MAX_TOP);
  checkRange(frame.domainTop, "domainTop", 0, MAX_TOP, { minExclusive: true });
  checkRange(frame.capWidth, "capWidth", 0, frame.width / 2);
  checkRange(frame.gapWidth, "gapWidth", 0, frame.width, { minExclusive: true });
  checkRange(frame.minBarWidth, "minBarWidth", 0, frame.width);
}

const DEFAULT_ROW = 24;

export function layoutBars(model: BarsModel, frame: BarsFrame, kit: ScaleKit = scaleKit): BarsLayout {
  checkFrame(frame);
  const { width } = frame;
  const rowHeight = frame.rowHeight ?? DEFAULT_ROW;
  const barHeight = frame.barHeight ?? rowHeight;
  const capWidth = frame.capWidth ?? Math.min(4, width / 2);
  const gapWidth = frame.gapWidth ?? Math.min(8, width);
  const minBarWidth = frame.minBarWidth ?? 0;
  const data = model.rows.map(({ datum }) => datum);

  // Unknown rows take no part in the axis; reference lines do, so they stay on it.
  const references = model.referenceLines.map((line) => line.value);
  const dataMax = maxOf(data);
  const spanning = [...(dataMax === null ? [] : [dataMax]), ...references, ...(frame.minTop === undefined ? [] : [frame.minTop])];
  const top = frame.domainTop ?? spanning.reduce<number | null>((max, value) => (max === null || value > max ? value : max), null);
  const usable = top !== null && top >= MIN_SPAN ? top : null;
  const span = usable ?? 1;
  const axis = frame.axis ?? "data";
  const nice = axis === "nice";
  const domain: [number, number] = nice ? kit.niceDomain(0, span) : [0, span];
  const rawTicks = axis === "none" ? [] : nice ? kit.ticks(domain[0], domain[1], frame.tickCount ?? 4) : usable === null ? [0] : [0, usable];
  const tickValues = model.unit === "count" ? rawTicks.filter(Number.isInteger) : rawTicks;

  const reserve = data.some((datum) => datum.kind === "partial") ? capWidth : 0;
  const x = kit.linearScale(domain, [0, width - reserve]);
  const widthOf = (value: number) => (value > 0 ? Math.min(width - reserve, Math.max(minBarWidth, x.map(value))) : 0);

  const slots = model.rows.map(({ key, datum, parts }, index): BarSlot => {
    const y = index * rowHeight;
    const barY = y + (rowHeight - barHeight) / 2;
    const base = { key, index, band: { x: 0, y, width, height: rowHeight } };
    const coverage = datum.coverage === undefined ? {} : { coverage: datum.coverage };
    if (datum.kind === "unknown") {
      return { kind: "unknown", ...base, gap: { x: 0, y: barY, width: gapWidth, height: barHeight }, reason: datum.reason, ...coverage };
    }
    const bar = { x: 0, y: barY, width: widthOf(datum.value), height: barHeight };
    const segments: Segment[] = [];
    let running = 0;
    for (const { key: series } of model.series) {
      const part = parts.find((candidate) => candidate.series === series)!.datum;
      if (part.kind === "unknown" || part.value === 0) continue;
      const start = x.map(running);
      running += part.value;
      segments.push({ series, kind: part.kind, value: part.value, rect: { x: start, y: barY, width: x.map(running) - start, height: barHeight } });
    }
    const flags = { estimated: datum.estimated, simulated: datum.simulated };
    if (datum.kind === "partial") {
      return { kind: "partial", ...base, bar, segments, remainder: { x: bar.x + bar.width, y: barY, width: capWidth, height: barHeight }, value: datum.value, ...coverage, ...flags };
    }
    return { kind: "known", ...base, bar, segments, value: datum.value, idle: isIdle(datum), ...flags };
  });

  return {
    kind: "bars",
    orientation: "horizontal",
    width,
    height: model.rows.length * rowHeight,
    domain,
    ticks: tickValues.map((value) => ({ value, x: x.map(value) })),
    slots,
    gaps: slots.flatMap((slot): GapMarker[] => (slot.kind === "unknown" ? [{ from: slot.index, to: slot.index, keys: [slot.key], rect: slot.gap, label: UNKNOWN_TEXT }] : [])),
    referenceLines: model.referenceLines.map((line) => ({ key: line.key, label: line.label, value: line.value, x: x.map(line.value) })),
  };
}
