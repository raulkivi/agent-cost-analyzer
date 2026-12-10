// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { stackNote, valueCell } from "../table/cells.js";
import type { ChartTable, TableCell, TableRow, ValueFormatter } from "../table/chart-table.js";
import { type Datum } from "../value/datum.js";
import type { StackPart } from "../value/stack.js";
import { coverageText } from "../value/words.js";
import type { BarsModel } from "./model.js";

const COVERAGE_HEADER = "Coverage";
const NOTE_HEADER = "Note";
const TOTAL_HEADER = "Total";

// A part's cell: its figure and, when the parts overlap (so the row has no
// coverage to say it), how many items a partly known one covers.
function partCell(datum: Datum, format: ValueFormatter, noun: string, own: boolean): TableCell {
  const cell = valueCell(datum, format);
  return own && datum.kind === "partial" && datum.coverage !== undefined ? { ...cell, text: `${cell.text} (${coverageText(datum.coverage, noun)})` } : cell;
}

// The table twin of the bars (charts-core.md §4): a column per series, a
// Total, and the optional Coverage and Note columns when any row needs them.
// One row per layout slot, in the model's order.
export function barsTable(model: BarsModel, format: ValueFormatter): ChartTable {
  const withCoverage = model.rows.some(({ datum }) => datum.coverage !== undefined);
  const withNote = model.rows.some(({ datum, parts }) => stackNote(model.series, datum, parts) !== "");
  const row = (key: string, header: string, datum: Datum, parts: readonly StackPart[]): TableRow => ({
    key,
    header,
    state: datum.kind,
    cells: [
      ...model.series.map((series) => partCell(parts.find((part) => part.series === series.key)!.datum, format, model.coverageNoun, model.partsOverlap)),
      ...(model.totalColumn ? [valueCell(datum, format)] : []),
      ...(withCoverage ? [{ text: datum.coverage === undefined ? "" : coverageText(datum.coverage, model.coverageNoun), state: "note" as const }] : []),
      ...(withNote ? [{ text: stackNote(model.series, datum, parts), state: "note" as const }] : []),
    ],
  });
  return {
    caption: model.title,
    rowHeader: model.categoryLabel,
    columns: [...model.series.map((series) => series.label), ...(model.totalColumn ? [TOTAL_HEADER] : []), ...(withCoverage ? [COVERAGE_HEADER] : []), ...(withNote ? [NOTE_HEADER] : [])],
    rows: model.rows.map((item) => row(item.key, item.label, item.datum, item.parts)),
    annotations: [
      ...model.referenceLines.map((line) => ({ key: line.key, header: line.label, text: format(line.value) })),
      ...model.notes.map((note) => ({ key: note.key, header: note.header, text: note.text })),
    ],
  };
}
