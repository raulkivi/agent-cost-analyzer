// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { GapMarker, Rect } from "../columns-over-time/layout.js";
import { scaleKit } from "../scale/scale-kit.js";
import type { ScaleKit } from "../scale/contract.js";
import { UNKNOWN_TEXT } from "../value/words.js";
import type { PartitionModel } from "./model.js";

// The geometry of a segmented bar in abstract plot units: origin at the top
// left, segments running right in the model's order. A renderer adds its
// margins, paints and text and does no share, width or missing-data
// arithmetic itself (docs/plans/ledger-v2/charts-core.md §3.6). An HTML
// renderer takes `width` 100 and writes each x and width as a percent.

export interface PartitionFrame {
  // The bar's width, above 0 and at most 1e6.
  readonly width: number;
  // The bar's height, above 0 and at most 1e4; default 10.
  readonly height?: number;
  // The unknown marker's width, above 0 and at most the bar's; default 8, or the bar.
  readonly gapWidth?: number;
}

interface SlotBase {
  readonly key: string;
  readonly index: number;
}

export interface KnownPartSlot extends SlotBase {
  readonly kind: "known";
  // From the end of the segment before it; width 0 for a part of 0.
  readonly rect: Rect;
  readonly value: number;
  // Percent of the span, one decimal; the shares add up to 100.0.
  readonly share: number;
}

export interface UnknownPartSlot extends SlotBase {
  readonly kind: "unknown";
  // The marker that stands for every unknown part: drawn, never left out.
  readonly gap: Rect;
  readonly reason: string;
}

export type PartitionSlot = KnownPartSlot | UnknownPartSlot;

export interface PartitionLayout {
  readonly kind: "partition";
  readonly width: number;
  readonly height: number;
  // 0 to the span: the larger of the total and the known parts.
  readonly domain: readonly [number, number];
  // One per model row, in the model's order.
  readonly slots: readonly PartitionSlot[];
  // At most one: after the known segments, for all the unknown parts.
  readonly gaps: readonly GapMarker[];
}

const MAX_EXTENT = 1e6;
const MAX_HEIGHT = 1e4;
const DEFAULT_HEIGHT = 10;
const DEFAULT_GAP = 8;
// Shares are kept in tenths of a percent.
const TENTHS = 1000;
// The smallest axis span the scale kit accepts (charts-core.md §6).
const MIN_SPAN = 1e-15;

function checkFrame(frame: PartitionFrame): void {
  const { width, height, gapWidth } = frame;
  if (!Number.isFinite(width) || !(width > 0) || width > MAX_EXTENT) throw new RangeError(`width must be above 0 and at most ${MAX_EXTENT}, got ${width}`);
  if (height !== undefined && (!Number.isFinite(height) || !(height > 0) || height > MAX_HEIGHT)) throw new RangeError(`height must be above 0 and at most ${MAX_HEIGHT}, got ${height}`);
  if (gapWidth !== undefined && (!Number.isFinite(gapWidth) || !(gapWidth > 0) || gapWidth > width)) throw new RangeError(`gapWidth must be above 0 and at most the width ${width}, got ${gapWidth}`);
}

// Shares in tenths of a percent by the largest-remainder rule, so they round
// to one decimal and still add up to 100.0 (ties go to the earlier part).
function sharesOf(values: readonly number[], span: number): number[] {
  const exact = values.map((value) => (value / span) * TENTHS);
  const shares = exact.map(Math.floor);
  let left = TENTHS - shares.reduce((sum, share) => sum + share, 0);
  const byRemainder = exact.map((value, index) => ({ index, remainder: value - shares[index]! })).sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of byRemainder) {
    if (left <= 0) break;
    shares[index]! += 1;
    left -= 1;
  }
  return shares.map((share) => share / 10);
}

export function layoutPartition(model: PartitionModel, frame: PartitionFrame, kit: ScaleKit = scaleKit): PartitionLayout {
  checkFrame(frame);
  const { width } = frame;
  const height = frame.height ?? DEFAULT_HEIGHT;
  const gapWidth = frame.gapWidth ?? Math.min(DEFAULT_GAP, width);
  const knownRows = model.rows.flatMap(({ datum }) => (datum.kind === "known" ? [datum.value] : []));
  const knownSum = knownRows.reduce((sum, value) => sum + value, 0);
  const given = model.total.kind === "unknown" ? 0 : model.total.value;
  const span = Math.max(given, knownSum);
  const unknownRows = model.rows.filter(({ datum }) => datum.kind === "unknown");
  const reserve = unknownRows.length > 0 ? gapWidth : 0;
  const scale = span >= MIN_SPAN ? kit.linearScale([0, span], [0, width - reserve]) : null;
  const shares = span >= MIN_SPAN ? sharesOf(knownRows, span) : knownRows.map(() => 0);

  let running = 0;
  let nextKnown = 0;
  const unknownSlots: number[] = [];
  const gap: Rect = { x: scale === null ? 0 : width - reserve, y: 0, width: gapWidth, height };
  const slots = model.rows.map(({ key, datum }, index): PartitionSlot => {
    if (datum.kind === "unknown") {
      unknownSlots.push(index);
      return { kind: "unknown", key, index, gap, reason: datum.reason };
    }
    const start = scale === null ? 0 : scale.map(running);
    running += datum.value;
    const end = scale === null ? 0 : scale.map(running);
    return { kind: "known", key, index, rect: { x: start, y: 0, width: end - start, height }, value: datum.value, share: shares[nextKnown++]! };
  });

  return {
    kind: "partition",
    width,
    height,
    domain: [0, span],
    slots,
    gaps: unknownSlots.length === 0 ? [] : [{ from: unknownSlots[0]!, to: unknownSlots[unknownSlots.length - 1]!, keys: unknownSlots.map((at) => model.rows[at]!.key), rect: gap, label: UNKNOWN_TEXT }],
  };
}
