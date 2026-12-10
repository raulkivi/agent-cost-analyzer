// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { gapsOf, type GapMarker, type Rect } from "../columns-over-time/layout.js";
import type { Coverage } from "../value/datum.js";
import type { WaterfallModel } from "./model.js";

// The geometry of a waterfall in abstract plot units: origin at the plot's
// top left, y growing down, the baseline (0) at the plot's bottom. A
// renderer adds its margins, paints and text; it computes no level, scale or
// missing-data rule of its own (docs/plans/ledger-v2/charts-core.md §3.5).

export interface WaterfallFrame {
  // The plot area, each above 0 and at most 1e6.
  readonly width: number;
  readonly height: number;
  // A bar is this share of its step, from above 0 to 1; default 0.6.
  readonly barFraction?: number;
  // And never wider than this, above 0; default 56.
  readonly barMax?: number;
  // A partly known total's remainder marker, 0 to height / 2; default 8.
  readonly capHeight?: number;
  // No bar is shorter, 0 to height; default 1.
  readonly minBarHeight?: number;
}

// up: the step raises the level; down: lowers it; level: changes nothing.
// A total reads up from the baseline, or level when it is 0.
export type WaterfallDirection = "up" | "down" | "level";

interface SlotBase {
  readonly key: string;
  readonly index: number;
  readonly step: "total" | "effect";
  // The step's whole column of the plot.
  readonly band: Rect;
}

export interface KnownWaterfallSlot extends SlotBase {
  readonly kind: "known";
  // From the level before to the level after; null when that level cannot be
  // known (an effect between two breaks): the figure is written, not drawn.
  readonly bar: Rect | null;
  readonly from: number | null;
  readonly to: number | null;
  readonly value: number;
  readonly direction: WaterfallDirection;
  readonly estimated: boolean;
  readonly simulated: boolean;
}

export interface PartialWaterfallSlot extends SlotBase {
  readonly kind: "partial";
  // Only a total can be partly known: its known part from the baseline.
  readonly bar: Rect;
  // "More, amount unknown": a fixed-height marker on top of the bar.
  readonly remainder: Rect;
  readonly from: 0;
  readonly to: number;
  readonly value: number;
  readonly direction: WaterfallDirection;
  readonly coverage?: Coverage;
  readonly estimated: boolean;
  readonly simulated: boolean;
}

export interface UnknownWaterfallSlot extends SlotBase {
  readonly kind: "unknown";
  // The bar's width and the plot's height: drawn, never left out.
  readonly gap: Rect;
  readonly reason: string;
  readonly coverage?: Coverage;
}

export type WaterfallSlot = KnownWaterfallSlot | PartialWaterfallSlot | UnknownWaterfallSlot;

// A dashed line at the level one step ends on, to the next step: an effect
// that starts there, or a total.
export interface WaterfallConnector {
  readonly from: number;
  readonly to: number;
  readonly value: number;
  readonly x1: number;
  readonly x2: number;
  readonly y: number;
}

export interface WaterfallLayout {
  readonly kind: "waterfall";
  readonly width: number;
  readonly height: number;
  readonly baselineY: number;
  readonly domain: readonly [number, number];
  // One per step, in the model's order.
  readonly slots: readonly WaterfallSlot[];
  readonly connectors: readonly WaterfallConnector[];
  // One per run of adjacent unknown steps, labeled once.
  readonly gaps: readonly GapMarker[];
}

const MAX_EXTENT = 1e6;
// Today's chart keeps a hair above 0 so a walk of zeros still has a scale.
const MIN_TOP = 1e-9;

function checkRange(value: number | undefined, what: string, min: number, max: number, minExclusive = false): void {
  if (value === undefined) return;
  const below = minExclusive ? !(value > min) : !(value >= min);
  if (!Number.isFinite(value) || below || value > max) throw new RangeError(`${what} must be ${minExclusive ? "above" : "from"} ${min} ${minExclusive ? "and at most" : "to"} ${max}, got ${value}`);
}

// Every bound is checked before any arithmetic on the frame.
function checkFrame(frame: WaterfallFrame): void {
  checkRange(frame.width, "width", 0, MAX_EXTENT, true);
  checkRange(frame.height, "height", 0, MAX_EXTENT, true);
  checkRange(frame.barFraction, "barFraction", 0, 1, true);
  checkRange(frame.barMax, "barMax", 0, MAX_EXTENT, true);
  checkRange(frame.capHeight, "capHeight", 0, frame.height / 2);
  checkRange(frame.minBarHeight, "minBarHeight", 0, frame.height);
}

export const sameLevel = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

const directionOf = (value: number): WaterfallDirection => (value > 0 ? "up" : value < 0 ? "down" : "level");

interface Levels {
  from: number | null;
  to: number | null;
}

// The running level. It is known after a known total and carries through
// known effects. A partly known total or an unknown step breaks it; the
// effects after a break are drawn back from the next known total, and any
// still without a level stay unplaced, never on a guessed one.
function levelsOf(model: WaterfallModel): Levels[] {
  const levels: Levels[] = model.steps.map(() => ({ from: null, to: null }));
  let level: number | null = null;
  model.steps.forEach(({ kind, datum }, index) => {
    const at = levels[index]!;
    if (kind === "total") {
      if (datum.kind !== "unknown") {
        at.from = 0;
        at.to = datum.value;
      }
      level = datum.kind === "known" ? datum.value : null;
    } else if (datum.kind === "unknown") {
      level = null;
    } else if (level !== null) {
      at.from = level;
      at.to = level + datum.value;
      level = at.to;
    }
  });
  model.steps.forEach(({ kind, datum }, index) => {
    if (kind !== "total" || datum.kind !== "known") return;
    let anchor = datum.value;
    for (let back = index - 1; back >= 0; back--) {
      const { kind: before, datum: value } = model.steps[back]!;
      const at = levels[back]!;
      if (before === "total" || value.kind === "unknown" || at.to !== null) break;
      at.to = anchor;
      at.from = anchor - value.value;
      anchor = at.from;
    }
  });
  return levels;
}

export function layoutWaterfall(model: WaterfallModel, frame: WaterfallFrame): WaterfallLayout {
  checkFrame(frame);
  const { width, height } = frame;
  const capHeight = frame.capHeight ?? Math.min(8, height / 2);
  const minBarHeight = frame.minBarHeight ?? Math.min(1, height);
  const count = model.steps.length;
  const step = width / count;
  const barWidth = Math.min(frame.barMax ?? 56, step * (frame.barFraction ?? 0.6));
  const levels = levelsOf(model);

  const placed = levels.flatMap(({ from, to }) => (from === null || to === null ? [] : [from, to]));
  const top = Math.max(MIN_TOP, ...placed);
  const reserve = model.steps.some(({ datum }) => datum.kind === "partial") ? capHeight : 0;
  const span = height - reserve;
  // Below the baseline is clipped to it, as today: a level under 0 means a
  // negative running total, which a cost walk does not reach.
  const y = (value: number) => height - (Math.max(0, value) / top) * span;
  const barX = (index: number) => step * index + (step - barWidth) / 2;

  const slots = model.steps.map(({ key, kind: role, datum }, index): WaterfallSlot => {
    const band = { x: step * index, y: 0, width: step, height };
    const base = { key, index, step: role, band };
    const coverage = datum.coverage === undefined ? {} : { coverage: datum.coverage };
    if (datum.kind === "unknown") return { kind: "unknown", ...base, gap: { x: barX(index), y: 0, width: barWidth, height }, reason: datum.reason, ...coverage };
    const { from, to } = levels[index]!;
    const flags = { estimated: datum.estimated, simulated: datum.simulated };
    const bar =
      from === null || to === null
        ? null
        : (() => {
            const upper = y(Math.max(from, to));
            return { x: barX(index), y: upper, width: barWidth, height: Math.max(minBarHeight, y(Math.min(from, to)) - upper) };
          })();
    if (datum.kind === "partial") {
      const known = bar!;
      return { kind: "partial", ...base, bar: known, remainder: { x: known.x, y: known.y - capHeight, width: barWidth, height: capHeight }, from: 0, to: datum.value, value: datum.value, direction: directionOf(datum.value), ...coverage, ...flags };
    }
    return { kind: "known", ...base, bar, from, to, value: datum.value, direction: directionOf(datum.value), ...flags };
  });

  const connectors: WaterfallConnector[] = [];
  for (let index = 0; index < count - 1; index++) {
    const here = slots[index]!;
    const next = slots[index + 1]!;
    // A partly known total's top is a lower bound, not a level.
    if (here.kind !== "known" || here.to === null || here.bar === null || next.kind === "unknown") continue;
    // Into a total the line runs at the level the walk arrives at, as today:
    // where the effects add up that is the total's top.
    const joins = next.kind === "known" && (next.step === "total" || next.from === here.to);
    if (!joins || next.bar === null) continue;
    connectors.push({ from: index, to: index + 1, value: here.to, x1: here.bar.x + here.bar.width, x2: next.bar.x, y: y(here.to) });
  }

  return { kind: "waterfall", width, height, baselineY: height, domain: [0, top], slots, connectors, gaps: gapsOf(slots) };
}
