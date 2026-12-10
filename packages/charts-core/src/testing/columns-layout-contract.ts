// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { BarsLayout } from "../bars/layout.js";
import type { BarsModel } from "../bars/model.js";
import type { ColumnsLayout } from "../columns-over-time/layout.js";
import type { ColumnsOverTimeModel } from "../columns-over-time/model.js";
import { toTable } from "../table/to-table.js";
import type { Datum } from "../value/datum.js";
import type { StackPart } from "../value/stack.js";
import { UNKNOWN_TEXT } from "../value/words.js";
import type { WaterfallLayout } from "../waterfall/layout.js";
import type { WaterfallModel } from "../waterfall/model.js";

// The columns, the bars and the waterfall share the rules; what differs is the
// noun in the messages and the direction a remainder points (up for a column
// or a waterfall total, right for a bar).
export type PlotModel = ColumnsOverTimeModel | BarsModel | WaterfallModel;
export type PlotLayout = ColumnsLayout | BarsLayout | WaterfallLayout;

interface Item {
  readonly key: string;
  readonly kind: Datum["kind"];
  readonly parts: readonly StackPart[] | undefined;
}

const itemsOf = (model: PlotModel): Item[] =>
  model.kind === "bars"
    ? model.rows.map((row) => ({ key: row.key, kind: row.datum.kind, parts: row.parts }))
    : model.kind === "waterfall"
      ? model.steps.map((step) => ({ key: step.key, kind: step.datum.kind, parts: undefined }))
      : model.columns.map((column) => ({ key: column.period.key, kind: column.datum.kind, parts: column.parts }));
const nounOf = (model: PlotModel) => (model.kind === "bars" ? "row" : model.kind === "waterfall" ? "step" : "period");

// Rules L1 to L7 of the renderer contract (docs/plans/ledger-v2/charts-core.md
// §5), checked over a model and its layout. Pure: it returns the violations,
// one line each and starting with the rule's number, so a test asserts
// `expect(checkColumnsLayout(model, layout)).toEqual([])`.

const TOLERANCE = 1e-9;

export function numbersIn(value: unknown, path: string, out: string[]): void {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) out.push(`${path} is ${value}`);
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => numbersIn(item, `${path}[${index}]`, out));
  } else if (value !== null && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) numbersIn(item, `${path}.${key}`, out);
  }
}

export function checkColumnsLayout(model: ColumnsOverTimeModel, layout: ColumnsLayout): string[] {
  return checkPlotLayout(model, layout);
}

export function checkBarsLayout(model: BarsModel, layout: BarsLayout): string[] {
  return checkPlotLayout(model, layout);
}

export function checkPlotLayout(model: PlotModel, layout: PlotLayout): string[] {
  const violations: string[] = [];
  const items = itemsOf(model);
  const noun = nounOf(model);

  // L1: every unknown datum is an unknown slot with a gap of positive area, and no bar.
  items.forEach(({ key, kind }, index) => {
    const slot = layout.slots[index];
    if (slot === undefined || slot.key !== key) {
      violations.push(`L1: slot ${index} is not ${noun} ${key}`);
    } else if (kind === "unknown") {
      if (slot.kind !== "unknown") violations.push(`L1: unknown ${noun} ${key} is a ${slot.kind} slot`);
      else if (!(slot.gap.width > 0 && slot.gap.height > 0)) violations.push(`L1: the gap of ${key} has no area`);
      if ("bar" in slot) violations.push(`L1: unknown ${noun} ${key} has a bar`);
    } else if (slot.kind === "unknown") {
      violations.push(`L1: ${kind} ${noun} ${key} is an unknown slot`);
    }
  });

  // L2: each unknown slot sits in exactly one gap marker, labeled "unknown".
  for (const slot of layout.slots) {
    const holders = layout.gaps.filter((gap) => gap.keys.includes(slot.key));
    if (slot.kind === "unknown" && holders.length !== 1) violations.push(`L2: unknown slot ${slot.key} is in ${holders.length} gap markers`);
    if (slot.kind !== "unknown" && holders.length > 0) violations.push(`L2: ${slot.kind} slot ${slot.key} is in a gap marker`);
  }
  for (const gap of layout.gaps) {
    if (gap.label !== UNKNOWN_TEXT) violations.push(`L2: a gap marker is labeled "${String(gap.label)}", not "${UNKNOWN_TEXT}"`);
  }

  // L3: every partial slot has a remainder inside the plot, resting on its bar.
  for (const slot of layout.slots) {
    if (slot.kind !== "partial") continue;
    const { remainder, bar } = slot;
    const inside = remainder.x >= -TOLERANCE && remainder.y >= -TOLERANCE && remainder.x + remainder.width <= layout.width + TOLERANCE && remainder.y + remainder.height <= layout.height + TOLERANCE;
    if (!(remainder.width > 0 && remainder.height > 0)) violations.push(`L3: the remainder of ${slot.key} has no area`);
    else if (!inside) violations.push(`L3: the remainder of ${slot.key} leaves the plot`);
    else if (layout.kind === "bars" ? remainder.x < bar.x + bar.width - TOLERANCE : remainder.y + remainder.height > bar.y + TOLERANCE) {
      violations.push(`L3: the remainder of ${slot.key} is not ${layout.kind === "bars" ? "after" : "above"} its bar`);
    }
  }

  // L4: no NaN or infinity anywhere in the layout.
  numbersIn(layout, "layout", violations);
  for (let index = violations.length - 1; index >= 0; index--) {
    if (violations[index]!.startsWith("layout")) violations[index] = `L4: ${violations[index]}`;
  }

  // L5: the table has the slots' keys in the slots' order, and each value cell states its slot's kind.
  const rows = toTable(model, String).rows;
  const slotKeys = layout.slots.map((slot) => slot.key);
  if (rows.length !== slotKeys.length || rows.some((row, index) => row.key !== slotKeys[index])) {
    violations.push(`L5: table rows [${rows.map((row) => row.key).join(", ")}] differ from slots [${slotKeys.join(", ")}]`);
  } else {
    rows.forEach((row, index) => {
      // A stacked row's first cell is one part; its own state is the whole's.
      const state = row.state ?? row.cells[0]?.state;
      if (state !== layout.slots[index]!.kind) violations.push(`L5: the value cell of ${row.key} is ${String(state)}, its slot ${layout.slots[index]!.kind}`);
    });
  }

  // L6 (stacked columns): a segment for each drawn part and for no other, in
  // the series order, inside the bar. An unknown part never has one.
  if (model.kind !== "waterfall" && layout.kind !== "waterfall" && model.series.length > 0) checkSegments(model, layout, violations);

  if (model.kind !== "waterfall" && layout.kind !== "waterfall") violations.push(...checkReferenceLines(model, layout, layout.kind === "bars" ? layout.width : layout.height));
  if (model.kind === "columns-over-time" && layout.kind === "columns-over-time") violations.push(...checkMarkers(model, layout));
  return violations;
}

// L9 (added in 4.3b): the layout has the model's markers (price changes,
// events), once each, in the model's order, every one inside the plot.
export function checkMarkers(model: { readonly markers: readonly { readonly key: string }[] }, layout: { readonly width: number; readonly markers: readonly { readonly key: string; readonly x: number }[] }): string[] {
  const violations: string[] = [];
  const want = model.markers.map((marker) => marker.key);
  const got = layout.markers.map((marker) => marker.key);
  if (got.length !== want.length || got.some((key, index) => key !== want[index])) {
    for (const key of want.filter((candidate) => !got.includes(candidate))) violations.push(`L9: marker ${key} is not in the layout`);
    if (violations.length === 0) violations.push(`L9: the layout has markers [${got.join(", ")}], the model [${want.join(", ")}]`);
    return violations;
  }
  for (const marker of layout.markers) {
    if (!(marker.x >= -TOLERANCE && marker.x <= layout.width + TOLERANCE)) violations.push(`L9: marker ${marker.key} is outside the plot`);
  }
  return violations;
}

// L7: the layout has the model's reference lines, once each and in the model's
// order, every one inside the plot (the axis spans them, so none falls off it).
export function checkReferenceLines(model: { readonly referenceLines: readonly { readonly key: string }[] }, layout: { readonly referenceLines: readonly ({ readonly key: string } & ({ readonly x: number } | { readonly y: number }))[] }, extent: number): string[] {
  const violations: string[] = [];
  const want = model.referenceLines.map((line) => line.key);
  const got = layout.referenceLines.map((line) => line.key);
  if (got.length !== want.length || got.some((key, index) => key !== want[index])) {
    for (const key of want.filter((candidate) => !got.includes(candidate))) violations.push(`L7: reference line ${key} is not in the layout`);
    if (violations.length === 0) violations.push(`L7: the layout has reference lines [${got.join(", ")}], the model [${want.join(", ")}]`);
    return violations;
  }
  for (const line of layout.referenceLines) {
    const at = "x" in line ? line.x : line.y;
    if (!(at >= -TOLERANCE && at <= extent + TOLERANCE)) violations.push(`L7: reference line ${line.key} is outside the plot`);
  }
  return violations;
}

function checkSegments(model: ColumnsOverTimeModel | BarsModel, layout: ColumnsLayout | BarsLayout, violations: string[]): void {
  itemsOf(model).forEach(({ key: periodKey, parts }, index) => {
    const slot = layout.slots[index];
    if (slot === undefined || slot.kind === "unknown" || parts === undefined) return;
    const want = model.series.flatMap(({ key }) => {
      const datum = parts.find((part) => part.series === key)?.datum;
      return datum === undefined || datum.kind === "unknown" || datum.value === 0 ? [] : [`${key}:${datum.kind}`];
    });
    const got = (slot.segments ?? []).map((segment) => `${segment.series}:${segment.kind}`);
    if (want.join(",") !== got.join(",")) violations.push(`L6: ${periodKey} should have segments [${want.join(", ")}], has [${got.join(", ")}]`);
    for (const { series, rect } of slot.segments ?? []) {
      const inside = rect.x >= slot.bar.x - TOLERANCE && rect.x + rect.width <= slot.bar.x + slot.bar.width + TOLERANCE && rect.y >= slot.bar.y - TOLERANCE && rect.y + rect.height <= slot.bar.y + slot.bar.height + TOLERANCE;
      if (!inside) violations.push(`L6: the ${series} segment of ${periodKey} leaves its bar`);
    }
  });
}
