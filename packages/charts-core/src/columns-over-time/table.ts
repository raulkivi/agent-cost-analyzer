// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ChartTable, TableCell, TableRow, ValueFormatter } from "../table/chart-table.js";
import { sumOf, type Datum } from "../value/datum.js";
import { coverageText, PARTLY_KNOWN_TEXT, UNKNOWN_TEXT } from "../value/words.js";
import type { ColumnsOverTimeModel } from "./model.js";

const COVERAGE_HEADER = "Coverage";
const NOTE_HEADER = "Note";
const TOTAL_HEADER = "Total";

function valueCell(datum: Datum, format: ValueFormatter): TableCell {
  return datum.kind === "unknown" ? { text: UNKNOWN_TEXT, state: "unknown" } : { text: format(datum.value), state: datum.kind };
}

// What the value alone does not say: why it is missing, that it is only
// partly known when no count says so, that it is an estimate or simulated.
function noteOf(datum: Datum): string {
  const notes: string[] = [];
  if (datum.kind === "unknown") notes.push(datum.reason);
  if (datum.kind === "partial" && datum.coverage === undefined) notes.push(PARTLY_KNOWN_TEXT);
  if (datum.kind !== "unknown" && datum.estimated) notes.push("estimate");
  if (datum.simulated) notes.push("simulated");
  return notes.join("; ");
}

export function columnsOverTimeTable(model: ColumnsOverTimeModel, format: ValueFormatter): ChartTable {
  const total = model.totalsRow ? sumOf(model.columns.map(({ datum }) => datum)) : undefined;
  const all = [...model.columns.map(({ datum }) => datum), ...(total === undefined ? [] : [total])];
  // Optional columns appear when any row needs them, so every row has the same cells.
  const withCoverage = all.some((datum) => datum.coverage !== undefined);
  const withNote = all.some((datum) => noteOf(datum) !== "");

  const row = (key: string, header: string, datum: Datum): TableRow => ({
    key,
    header,
    cells: [
      valueCell(datum, format),
      ...(withCoverage ? [{ text: datum.coverage === undefined ? "" : coverageText(datum.coverage, model.coverageNoun), state: "note" as const }] : []),
      ...(withNote ? [{ text: noteOf(datum), state: "note" as const }] : []),
    ],
  });

  return {
    caption: model.title,
    rowHeader: model.periodLabel,
    columns: [model.valueLabel, ...(withCoverage ? [COVERAGE_HEADER] : []), ...(withNote ? [NOTE_HEADER] : [])],
    rows: model.columns.map(({ period, datum }) => row(period.key, period.longLabel ?? period.label, datum)),
    ...(total === undefined ? {} : { footer: row("total", TOTAL_HEADER, total) }),
    // Reference lines first, then markers left to right along the axis.
    annotations: [
      ...model.referenceLines.map((line) => ({ key: line.key, header: line.label, text: format(line.value) })),
      ...[...model.markers].sort((a, b) => a.position - b.position).map((marker) => ({ key: marker.key, header: marker.label, text: marker.description })),
    ],
  };
}
