// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { BarsLayout } from "../bars/layout.js";
import { barsSummary, type BarsModel } from "../bars/model.js";
import type { ColumnsLayout } from "../columns-over-time/layout.js";
import { columnsOverTimeSummary, type ColumnsOverTimeModel } from "../columns-over-time/model.js";
import type { LinesLayout } from "../lines/layout.js";
import { linesSummary, type LinesModel } from "../lines/model.js";
import type { PartitionLayout } from "../partition/layout.js";
import { partitionSummary, type PartitionModel } from "../partition/model.js";
import type { ValueFormatter } from "../table/chart-table.js";
import { toTable } from "../table/to-table.js";
import { UNKNOWN_TEXT } from "../value/words.js";
import type { WaterfallLayout } from "../waterfall/layout.js";
import { waterfallSummary, waterfallValueText, type WaterfallModel } from "../waterfall/model.js";

// Rules D1 to D8 of the renderer contract (docs/plans/ledger-v2/charts-core.md
// §5), checked over a rendered DOM. The core has no DOM, so the DOM is typed
// by the few members the rules read: a browser Element satisfies it, a test
// environment (jsdom) supplies the Element, and this file imports nothing
// but the core's own modules. Paint is never checked.
//
// The hooks a renderer writes (the contract's only claim on the markup):
//   [data-chart]         the chart's root, with aria-label (the name) and optional aria-description
//   [data-compact]       on the root of a compact chart, whose gap markers carry no visible label
//   [data-unknown]       one per gap marker: itself or a rect inside it has x, y, width, height;
//                        an HTML renderer has data-box="x y width height" in the layout's units instead
//   [data-partial=key]   one per partial slot
//   [data-bar=key]       a drawn bar; never for an unknown slot
//   [data-reference=key] one per reference line
//   [data-number]        every number the chart writes (a tick, a value)
//   [data-marker]        one per marker (a price change, an event) of the layout
//   a button named "View as table", which swaps the chart for a table

export interface ContractElement {
  readonly textContent: string | null;
  getAttribute(name: string): string | null;
  querySelectorAll(selectors: string): ArrayLike<ContractElement>;
}

export interface RenderedChart {
  // Contains the chart, the "View as table" button and, once shown, the table.
  readonly root: ContractElement;
  // Where the layout's origin sits in the renderer's coordinates: its margins.
  readonly origin: { readonly x: number; readonly y: number };
  // Presses "View as table" and returns when the table is in the DOM.
  showTable(): void | Promise<void>;
}

export interface RendererContract<Model, Layout> {
  readonly model: Model;
  readonly layout: Layout;
  readonly format: ValueFormatter;
  // Renders the model with this layout and formatter, and returns the DOM.
  readonly render: (input: { model: Model; layout: Layout; format: ValueFormatter }) => RenderedChart;
}

export type ColumnsRendererContract = RendererContract<ColumnsOverTimeModel, ColumnsLayout>;
export type BarsRendererContract = RendererContract<BarsModel, BarsLayout>;

export type LinesRendererContract = RendererContract<LinesModel, LinesLayout>;
export type PartitionRendererContract = RendererContract<PartitionModel, PartitionLayout>;

export type WaterfallRendererContract = RendererContract<WaterfallModel, WaterfallLayout>;

type AnyContract =
  | RendererContract<ColumnsOverTimeModel, ColumnsLayout>
  | RendererContract<BarsModel, BarsLayout>
  | RendererContract<LinesModel, LinesLayout>
  | RendererContract<PartitionModel, PartitionLayout>
  | WaterfallRendererContract;
type AnyModel = AnyContract["model"];

function unknownCountOf(model: AnyModel): number {
  switch (model.kind) {
    case "bars":
      return barsSummary(model).unknownCount;
    case "lines":
      return linesSummary(model).unknownCount;
    case "partition":
      return partitionSummary(model).unknownCount;
    case "waterfall":
      return waterfallSummary(model).unknownCount;
    case "columns-over-time":
      return columnsOverTimeSummary(model).unknownCount;
  }
}
const NOUNS: Record<AnyModel["kind"], string> = { bars: "rows", lines: "points", partition: "components", waterfall: "steps", "columns-over-time": "periods" };
const nounsOf = (model: AnyModel): string => NOUNS[model.kind];

// What a chart may write besides format(value): a waterfall's effects carry
// their sign ("+4.13", "−1.86").
const writtenTextsOf = (model: AnyModel, format: ValueFormatter): string[] => (model.kind === "waterfall" ? model.steps.flatMap((step) => (step.datum.kind === "unknown" ? [] : [waterfallValueText(step, format)])) : []);

// What rules D1 to D7 read of a layout, whatever its kind: the gap markers,
// the figures drawn and the keys a [data-partial] or [data-bar] carries. A
// line's point is keyed `series:period`.
interface Facts {
  readonly gaps: readonly { readonly from: number; readonly to: number; readonly rect: { x: number; y: number; width: number; height: number } }[];
  readonly slots: readonly { readonly key: string; readonly kind: "known" | "partial" | "unknown"; readonly value?: number }[];
  readonly ticks: readonly { readonly value: number }[];
  readonly referenceLines: readonly { readonly key: string; readonly value: number }[];
}

function factsOf(layout: ColumnsLayout | BarsLayout | LinesLayout | PartitionLayout | WaterfallLayout): Facts {
  if (layout.kind === "partition") {
    return { gaps: layout.gaps, ticks: [], referenceLines: [], slots: layout.slots.map((slot) => ({ key: slot.key, kind: slot.kind, ...(slot.kind === "known" ? { value: slot.value } : {}) })) };
  }
  // An effect is written with its sign (writtenTextsOf), never as format(value).
  if (layout.kind === "waterfall") return { ...layout, slots: layout.slots.map((slot) => (slot.step === "effect" || slot.kind === "unknown" ? { key: slot.key, kind: slot.kind } : slot)), ticks: [], referenceLines: [] };
  if (layout.kind !== "lines") return layout;
  return { ...layout, slots: layout.series.flatMap((series) => series.points.map((point) => ({ key: point.id, kind: point.kind, ...(point.kind === "unknown" ? {} : { value: point.value }) }))) };
}

const TOLERANCE = 0.01;
const TABLE_BUTTON = "View as table";

const all = (root: ContractElement, selector: string): ContractElement[] => Array.from(root.querySelectorAll(selector));
const text = (element: ContractElement) => (element.textContent ?? "").replace(/\s+/g, " ").trim();
const number = (element: ContractElement, name: string) => Number(element.getAttribute(name) ?? 0);

function boxOf(element: ContractElement): { x: number; y: number; width: number; height: number } | null {
  const declared = element.getAttribute("data-box");
  if (declared !== null) {
    const [x, y, width, height] = declared.split(/\s+/).map(Number);
    return { x: x!, y: y!, width: width!, height: height! };
  }
  const holder = element.getAttribute("width") === null ? all(element, "rect")[0] : element;
  if (holder === undefined) return null;
  return { x: number(holder, "x"), y: number(holder, "y"), width: number(holder, "width"), height: number(holder, "height") };
}

function checkDrawing(chart: RenderedChart, { model, layout: drawn, format }: AnyContract, violations: string[]): void {
  const { root, origin } = chart;
  const layout = factsOf(drawn);
  const markers = all(root, "[data-unknown]");

  // D1: one [data-unknown] per gap marker, its box the marker's rect plus the margins.
  if (markers.length !== layout.gaps.length) {
    violations.push(`D1: ${markers.length} [data-unknown] elements for ${layout.gaps.length} gap markers`);
  } else {
    layout.gaps.forEach((gap, index) => {
      const box = boxOf(markers[index]!);
      const want = { x: gap.rect.x + origin.x, y: gap.rect.y + origin.y, width: gap.rect.width, height: gap.rect.height };
      const off = box === null || (Object.keys(want) as (keyof typeof want)[]).some((key) => Math.abs(box[key] - want[key]) > TOLERANCE);
      if (off) violations.push(`D1: gap marker ${gap.from}-${gap.to} should sit at ${JSON.stringify(want)}, found ${JSON.stringify(box)}`);
    });
  }

  // D2: the word "unknown" for every gap marker, written in it unless the chart is compact.
  const compact = all(root, "[data-chart]").some((chartRoot) => chartRoot.getAttribute("data-compact") !== null);
  markers.forEach((marker, index) => {
    if (!compact && !text(marker).includes(UNKNOWN_TEXT)) violations.push(`D2: gap marker ${index} does not say "${UNKNOWN_TEXT}"`);
  });

  // D3: one [data-partial] per partial slot.
  const partialKeys = layout.slots.flatMap((slot) => (slot.kind === "partial" ? [slot.key] : []));
  const found = all(root, "[data-partial]").map((element) => element.getAttribute("data-partial"));
  if (found.length !== partialKeys.length || partialKeys.some((key) => !found.includes(key))) {
    violations.push(`D3: [data-partial] on [${found.join(", ")}], partial slots are [${partialKeys.join(", ")}]`);
  }

  // D4: no bar for an unknown slot.
  const unknownKeys = new Set(layout.slots.flatMap((slot) => (slot.kind === "unknown" ? [slot.key] : [])));
  for (const bar of all(root, "[data-bar]")) {
    const key = bar.getAttribute("data-bar") ?? "";
    if (unknownKeys.has(key)) violations.push(`D4: a bar is drawn for unknown slot ${key}`);
  }

  // D5: an accessible name, which says how many periods are unknown.
  const named = all(root, "[data-chart]")[0];
  const name = named?.getAttribute("aria-label")?.trim() ?? "";
  if (name === "") {
    violations.push("D5: the chart has no accessible name");
  } else {
    const unknownCount = unknownCountOf(model);
    const said = `${name} ${named?.getAttribute("aria-description") ?? ""}`;
    if (unknownCount > 0 && !(said.includes(UNKNOWN_TEXT) && new RegExp(`(^|\\D)${unknownCount}(\\D|$)`).test(said))) {
      violations.push(`D5: the name "${name}" does not say that ${unknownCount} ${nounsOf(model)} are ${UNKNOWN_TEXT}`);
    }
  }

  // D8: one [data-reference] per reference line, carrying the line's key.
  const referenced = all(root, "[data-reference]").map((element) => element.getAttribute("data-reference"));
  const wantReferences = layout.referenceLines.map((line) => line.key);
  if (referenced.length !== wantReferences.length || wantReferences.some((key) => !referenced.includes(key))) {
    violations.push(`D8: [data-reference] on [${referenced.join(", ")}], reference lines are [${wantReferences.join(", ")}]`);
  }

  // D9: one [data-marker] per marker of the layout (a price change, an event).
  const marked = all(root, "[data-marker]").length;
  const wantMarkers = "markers" in drawn ? drawn.markers.length : 0;
  if (marked !== wantMarkers) violations.push(`D9: ${marked} [data-marker] elements for ${wantMarkers} markers`);

  // D7: every number written is the formatter's output for a figure of the layout, and every tick is written.
  const figures = [
    ...layout.ticks.map((tick) => tick.value),
    ...layout.referenceLines.map((line) => line.value),
    ...layout.slots.flatMap((slot) => (slot.value === undefined ? [] : [slot.value])),
  ];
  const allowed = new Set([...figures.map((value) => format(value)), ...writtenTextsOf(model, format)]);
  const written = all(root, "[data-number]").map(text);
  for (const item of written) {
    if (!allowed.has(item)) violations.push(`D7: "${item}" is not the formatter's output for a value of the layout`);
  }
  for (const tick of layout.ticks) {
    if (!written.includes(format(tick.value))) violations.push(`D7: the tick ${tick.value} is not written as "${format(tick.value)}"`);
  }
}

async function checkTable(chart: RenderedChart, { model, format }: AnyContract, violations: string[]): Promise<void> {
  const { root } = chart;
  // D6: a "View as table" control that shows the model's table.
  if (!all(root, "button").some((button) => text(button) === TABLE_BUTTON)) {
    violations.push(`D6: no "${TABLE_BUTTON}" button`);
    return;
  }
  await chart.showTable();
  const tables = all(root, "table");
  if (tables.length !== 1) {
    violations.push(`D6: ${tables.length} tables after "${TABLE_BUTTON}", expected 1`);
    return;
  }
  const table = tables[0]!;
  const want = toTable(model, format);
  const caption = all(table, "caption")[0];
  if (caption === undefined || text(caption) !== want.caption) violations.push(`D6: the table's caption is "${caption === undefined ? "" : text(caption)}", not "${want.caption}"`);
  const headers = all(table, "thead th").map(text);
  const wantHeaders = [want.rowHeader, ...want.columns];
  if (headers.join("\n") !== wantHeaders.join("\n")) violations.push(`D6: the table's headers are [${headers.join(", ")}], not [${wantHeaders.join(", ")}]`);
  const rows = all(table, "tbody tr, tfoot tr").map((row) => all(row, "th, td").map(text));
  const wantRows = [...want.rows, ...(want.footer === undefined ? [] : [want.footer])].map((row) => [row.header, ...row.cells.map((cell) => cell.text)]);
  // The annotations (reference lines, notes) follow the rows, one row each: their header, then their text.
  const wantNotes = want.annotations.map((note) => [note.header, note.text]);
  const body = rows.slice(0, wantRows.length);
  const notes = rows.slice(wantRows.length).map((row) => row.slice(0, 2));
  if (rows.length !== wantRows.length + wantNotes.length || body.some((row, index) => row.join("\n") !== wantRows[index]!.join("\n")) || notes.some((row, index) => row.join("\n") !== wantNotes[index]!.join("\n"))) {
    violations.push(`D6: the table's rows differ: found ${JSON.stringify(rows)}, expected ${JSON.stringify([...wantRows, ...wantNotes])} (annotations as header and text)`);
  }
}

// Renders the contract's model through the renderer and returns every
// violation of D1 to D7, one line each starting with the rule's number.
export async function checkColumnsRenderer(contract: ColumnsRendererContract): Promise<string[]> {
  return checkRenderer(contract, () => contract.render({ model: contract.model, layout: contract.layout, format: contract.format }));
}

// The same rules for the bars: a gap marker per unknown row, a remainder at a
// partly known row's end, and the figures written at the bars.
export async function checkBarsRenderer(contract: BarsRendererContract): Promise<string[]> {
  return checkRenderer(contract, () => contract.render({ model: contract.model, layout: contract.layout, format: contract.format }));
}

// The same rules for the lines: a gap marker per run of unknown points of a
// series, and a hollow marker on each partial point. A compact line (the
// sparkline) writes no numbers and may keep "unknown" in its accessible name.
export async function checkLinesRenderer(contract: LinesRendererContract): Promise<string[]> {
  return checkRenderer(contract, () => contract.render({ model: contract.model, layout: contract.layout, format: contract.format }));
}

// The same rules for the partition: one gap marker after the known segments
// for all the unknown parts, no partly known part, no ticks. The segmented
// bar is compact: the marker needs no visible word when the name says how many
// components are unknown.
export async function checkPartitionRenderer(contract: PartitionRendererContract): Promise<string[]> {
  return checkRenderer(contract, () => contract.render({ model: contract.model, layout: contract.layout, format: contract.format }));
}

// The same rules for the waterfall: a gap marker per run of unknown steps, a
// remainder on a partly known total, and the figures written as the table
// writes them (an effect with its sign).
export async function checkWaterfallRenderer(contract: WaterfallRendererContract): Promise<string[]> {
  return checkRenderer(contract, () => contract.render({ model: contract.model, layout: contract.layout, format: contract.format }));
}

async function checkRenderer(contract: AnyContract, draw: () => RenderedChart): Promise<string[]> {
  const violations: string[] = [];
  const chart = draw();
  checkDrawing(chart, contract, violations);
  await checkTable(chart, contract, violations);
  return violations;
}
