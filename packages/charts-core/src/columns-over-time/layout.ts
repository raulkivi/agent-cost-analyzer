// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ScaleKit } from "../scale/contract.js";
import { scaleKit } from "../scale/scale-kit.js";
import { isIdle, maxOf, type Coverage } from "../value/datum.js";
import { UNKNOWN_TEXT } from "../value/words.js";
import type { ColumnsOverTimeModel } from "./model.js";

// The geometry of a columns-over-time chart in abstract plot units: origin
// at the plot's top left, y growing downward (as in SVG). A renderer adds
// its margins, paints and text; it computes no scale and no missing-data
// rule of its own (docs/plans/ledger-v2/charts-core.md §3.1, §5).

export interface ColumnsFrame {
  // The plot area, without the axes' margins.
  readonly width: number;
  readonly height: number;
  // Default 0: the columns share `width`. Above it, the content grows past
  // `width` and the renderer scrolls.
  readonly minStep?: number;
  // Bar width = clamp(step × fraction − inset, min, max), never wider than the step.
  readonly bar?: { readonly fraction?: number; readonly inset?: number; readonly min?: number; readonly max?: number };
  // "nice": round ticks (default). "data": only 0 and the largest figure.
  readonly yAxis?: "nice" | "data";
  // About this many ticks in "nice" mode; default 4.
  readonly tickCount?: number;
  // Height of a partly known period's remainder marker; default 8. When any
  // period is partly known the top of the plot is kept free for it.
  readonly capHeight?: number;
  // A figure above 0 is never drawn shorter than this; default 1.
  readonly minBarHeight?: number;
  readonly labels?: { readonly width?: number; readonly maxLabels?: number; readonly keepLast?: boolean };
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface SlotBase {
  readonly key: string;
  readonly index: number;
  // The period's whole column of the plot: the hover and selection target.
  readonly band: Rect;
}

// One series' part of a stacked column: the rectangle between the running
// total of the parts below it and its own top. The renderer's gap between
// segments (2 units today) is the renderer's to take off.
export interface Segment {
  readonly series: string;
  readonly kind: "known" | "partial";
  readonly value: number;
  readonly rect: Rect;
}

export interface KnownSlot extends SlotBase {
  readonly kind: "known";
  readonly bar: Rect;
  // Only on a stacked column: the drawn parts in series order. An unknown
  // part and a part of 0 have no segment.
  readonly segments?: readonly Segment[];
  readonly value: number;
  // A known 0 over no items.
  readonly idle: boolean;
  readonly estimated: boolean;
  readonly simulated: boolean;
}

export interface PartialSlot extends SlotBase {
  readonly kind: "partial";
  // The known part, from the baseline.
  readonly bar: Rect;
  readonly segments?: readonly Segment[];
  // The unknown rest: a fixed-height marker on top of the bar. Its size says
  // "more, amount unknown", never how much more.
  readonly remainder: Rect;
  readonly value: number;
  readonly coverage?: Coverage;
  readonly estimated: boolean;
  readonly simulated: boolean;
}

export interface UnknownSlot extends SlotBase {
  readonly kind: "unknown";
  // The full height of the plot at the bar's place: drawn, never left out.
  readonly gap: Rect;
  readonly reason: string;
  readonly coverage?: Coverage;
}

export type ColumnSlot = KnownSlot | PartialSlot | UnknownSlot;

// One labeled marker per run of adjacent unknown periods, so the word
// "unknown" is written once per run rather than crowding the axis.
export interface GapMarker {
  readonly from: number;
  readonly to: number;
  readonly keys: readonly string[];
  readonly rect: Rect;
  readonly label: typeof UNKNOWN_TEXT;
}

export interface ColumnsLayout {
  readonly kind: "columns-over-time";
  // The content width: the frame's, or more when the minimum step needs it.
  readonly width: number;
  readonly height: number;
  readonly baselineY: number;
  readonly domain: readonly [number, number];
  readonly ticks: readonly { readonly value: number; readonly y: number }[];
  // One per period, in the model's order.
  readonly slots: readonly ColumnSlot[];
  readonly gaps: readonly GapMarker[];
  readonly axisLabels: readonly { readonly index: number; readonly key: string; readonly label: string; readonly x: number }[];
  readonly referenceLines: readonly { readonly key: string; readonly label: string; readonly value: number; readonly y: number }[];
  readonly markers: readonly { readonly key: string; readonly kind: string; readonly label: string; readonly x: number }[];
}

// Larger than any screen or viewBox the product draws.
const MAX_EXTENT = 1e6;
const MAX_STEP = 1e4;
const MAX_TICKS = 20;
// The smallest axis span the scale kit accepts (charts-core.md §6).
const MIN_SPAN = 1e-15;
const DEFAULT_BAR = { fraction: 0.7, inset: 0, min: 1, max: 20 };

function checkRange(value: number | undefined, what: string, min: number, max: number, { integer = false, minExclusive = false } = {}): void {
  if (value === undefined) return;
  const below = minExclusive ? !(value > min) : !(value >= min);
  if (!Number.isFinite(value) || below || value > max || (integer && !Number.isInteger(value))) {
    throw new RangeError(`${what} must be ${integer ? "an integer " : ""}${minExclusive ? "above" : "from"} ${min} ${minExclusive ? "and at most" : "to"} ${max}, got ${value}`);
  }
}

// Every bound is checked before any arithmetic on the frame.
function checkFrame(frame: ColumnsFrame): void {
  checkRange(frame.width, "width", 0, MAX_EXTENT, { minExclusive: true });
  checkRange(frame.height, "height", 0, MAX_EXTENT, { minExclusive: true });
  checkRange(frame.minStep, "minStep", 0, MAX_STEP);
  checkRange(frame.tickCount, "tickCount", 0, MAX_TICKS, { integer: true });
  checkRange(frame.capHeight, "capHeight", 0, frame.height / 2);
  checkRange(frame.minBarHeight, "minBarHeight", 0, frame.height);
  checkRange(frame.bar?.fraction, "bar.fraction", 0, 1, { minExclusive: true });
  checkRange(frame.bar?.inset, "bar.inset", 0, MAX_STEP);
  checkRange(frame.bar?.min, "bar.min", 0, MAX_STEP);
  checkRange(frame.bar?.max, "bar.max", 0, MAX_STEP);
  const [minBar, maxBar] = [frame.bar?.min ?? DEFAULT_BAR.min, frame.bar?.max ?? DEFAULT_BAR.max];
  if (minBar > maxBar) throw new RangeError(`bar.min (${minBar}) cannot exceed bar.max (${maxBar})`);
  checkRange(frame.labels?.width, "labels.width", 0, MAX_EXTENT);
  checkRange(frame.labels?.maxLabels, "labels.maxLabels", 1, MAX_EXTENT, { integer: true });
}

export function layoutColumnsOverTime(model: ColumnsOverTimeModel, frame: ColumnsFrame, kit: ScaleKit = scaleKit): ColumnsLayout {
  checkFrame(frame);
  const { height } = frame;
  const capHeight = frame.capHeight ?? 8;
  const minBarHeight = frame.minBarHeight ?? 1;
  const data = model.columns.map(({ datum }) => datum);

  // Unknown data take no part in the axis; reference lines do, so they stay on it.
  const references = model.referenceLines.map((line) => line.value);
  const dataMax = maxOf(data);
  const top = [...(dataMax === null ? [] : [dataMax]), ...references].reduce<number | null>((max, value) => (max === null || value > max ? value : max), null);
  // A top below the smallest span the scale kit divides gets the default
  // axis; its bar still shows at the minimum height.
  const usable = top !== null && top >= MIN_SPAN ? top : null;
  const span = usable ?? 1;
  const nice = frame.yAxis !== "data";
  const domain: [number, number] = nice ? kit.niceDomain(0, span) : [0, span];
  const rawTicks = nice ? kit.ticks(domain[0], domain[1], frame.tickCount ?? 4) : usable === null ? [0] : [0, usable];
  // A count is whole: the in-between ticks of a small axis (0.2, 0.4) are not.
  const tickValues = model.unit === "count" ? rawTicks.filter(Number.isInteger) : rawTicks;

  const reserve = data.some((datum) => datum.kind === "partial") ? capHeight : 0;
  const y = kit.linearScale(domain, [height, reserve]);
  const bands = kit.bandLayout({
    count: data.length,
    width: frame.width,
    minStep: frame.minStep ?? 0,
    barFraction: frame.bar?.fraction ?? DEFAULT_BAR.fraction,
    barInset: frame.bar?.inset ?? DEFAULT_BAR.inset,
    minBar: frame.bar?.min ?? DEFAULT_BAR.min,
    maxBar: frame.bar?.max ?? DEFAULT_BAR.max,
  });

  const barRect = (index: number, value: number): Rect => {
    const place = bands.bars[index]!;
    const drawn = height - y.map(value);
    const barHeight = value > 0 ? Math.max(minBarHeight, drawn) : 0;
    return { x: place.x, y: height - barHeight, width: place.width, height: barHeight };
  };

  const segmentsOf = (parts: NonNullable<ColumnsOverTimeModel["columns"][number]["parts"]>, bar: Rect): Segment[] => {
    const segments: Segment[] = [];
    let running = 0;
    for (const { key: series } of model.series) {
      const part = parts.find((candidate) => candidate.series === series)!.datum;
      if (part.kind === "unknown" || part.value === 0) continue;
      const top = y.map(running + part.value);
      const bottom = y.map(running);
      running += part.value;
      segments.push({ series, kind: part.kind, value: part.value, rect: { x: bar.x, y: top, width: bar.width, height: bottom - top } });
    }
    return segments;
  };

  const slots = model.columns.map(({ period, datum, parts }, index): ColumnSlot => {
    const band = { x: bands.bands[index]!.x, y: 0, width: bands.step, height };
    const base = { key: period.key, index, band };
    const coverage = datum.coverage === undefined ? {} : { coverage: datum.coverage };
    if (datum.kind === "unknown") {
      return { kind: "unknown", ...base, gap: { x: bands.bars[index]!.x, y: 0, width: bands.barWidth, height }, reason: datum.reason, ...coverage };
    }
    const bar = barRect(index, datum.value);
    const flags = { estimated: datum.estimated, simulated: datum.simulated };
    const stack = parts === undefined ? {} : { segments: segmentsOf(parts, bar) };
    if (datum.kind === "partial") {
      return { kind: "partial", ...base, bar, ...stack, remainder: { x: bar.x, y: Math.max(0, bar.y - capHeight), width: bar.width, height: Math.min(capHeight, bar.y) }, value: datum.value, ...coverage, ...flags };
    }
    return { kind: "known", ...base, bar, ...stack, value: datum.value, idle: isIdle(datum), ...flags };
  });

  return {
    kind: "columns-over-time",
    width: Math.max(frame.width, bands.contentWidth),
    height,
    baselineY: height,
    domain,
    ticks: tickValues.map((value) => ({ value, y: y.map(value) })),
    slots,
    gaps: gapsOf(slots),
    axisLabels: kit
      .thinLabels({ count: data.length, step: bands.step, labelWidth: frame.labels?.width ?? 0, ...(frame.labels?.maxLabels === undefined ? {} : { maxLabels: frame.labels.maxLabels }), keepLast: frame.labels?.keepLast ?? false })
      .map((index) => ({ index, key: model.columns[index]!.period.key, label: model.columns[index]!.period.label, x: bands.bands[index]!.x + bands.step / 2 })),
    referenceLines: model.referenceLines.map((line) => ({ key: line.key, label: line.label, value: line.value, y: y.map(line.value) })),
    markers: model.markers.map((marker) => ({ key: marker.key, kind: marker.kind, label: marker.label, x: marker.position * bands.step })),
  };
}

// Any slot with an index and, when unknown, a gap rect: the waterfall
// merges its runs of unknown steps the same way.
interface GapSlot {
  readonly kind: string;
  readonly key: string;
  readonly index: number;
  readonly gap?: Rect;
}

export function gapsOf(slots: readonly GapSlot[]): GapMarker[] {
  const gaps: GapMarker[] = [];
  let run: (GapSlot & { readonly gap: Rect })[] = [];
  const close = () => {
    const first = run[0];
    const last = run[run.length - 1];
    if (first !== undefined && last !== undefined) {
      gaps.push({
        from: first.index,
        to: last.index,
        keys: run.map((slot) => slot.key),
        rect: { x: first.gap.x, y: 0, width: last.gap.x + last.gap.width - first.gap.x, height: first.gap.height },
        label: UNKNOWN_TEXT,
      });
    }
    run = [];
  };
  for (const slot of slots) {
    if (slot.kind === "unknown" && slot.gap !== undefined) run.push({ ...slot, gap: slot.gap });
    else close();
  }
  close();
  return gaps;
}
