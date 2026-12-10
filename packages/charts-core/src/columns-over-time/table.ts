// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ChartTable, TableCell, TableRow, ValueFormatter } from "../table/chart-table.js";
import { sumOf, type Datum } from "../value/datum.js";
import type { StackPart } from "../value/stack.js";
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

// A stacked row: a cell per series (the part's own words), the total when
// asked for, then the optional columns about the whole figure.
function stackedRow(model: ColumnsOverTimeModel, format: ValueFormatter, extras: { coverage: boolean; note: boolean }) {
  return (key: string, header: string, datum: Datum, parts: readonly StackPart[] | undefined): TableRow => {
    const cells = model.series.map(({ key: series }) => {
      const part = parts?.find((candidate) => candidate.series === series)?.datum;
      return part === undefined ? sumCell(model, series, format) : valueCell(part, format);
    });
    return {
      key,
      header,
      state: datum.kind,
      cells: [
        ...cells,
        ...(model.totalColumn ? [valueCell(datum, format)] : []),
        ...(extras.coverage ? [{ text: datum.coverage === undefined ? "" : coverageText(datum.coverage, model.coverageNoun), state: "note" as const }] : []),
        ...(extras.note ? [{ text: stackNote(model, datum, parts), state: "note" as const }] : []),
      ],
    };
  };
}

// The footer's cell of one series: the sum of that series over every column.
function sumCell(model: ColumnsOverTimeModel, series: string, format: ValueFormatter): TableCell {
  return valueCell(sumOf(model.columns.map((column) => column.parts!.find((part) => part.series === series)!.datum)), format);
}

// A stacked row says why a part is missing, and what the total adds to that.
function stackNote(model: ColumnsOverTimeModel, datum: Datum, parts: readonly StackPart[] | undefined): string {
  const labelOf = (key: string) => model.series.find((series) => series.key === key)!.label;
  const missing = datum.kind === "unknown" ? [] : (parts ?? []).flatMap((part) => (part.datum.kind === "unknown" ? [`${labelOf(part.series)}: ${part.datum.reason}`] : []));
  return [noteOf(datum), ...missing].filter((note) => note !== "").join("; ");
}

function stackedTable(model: ColumnsOverTimeModel, format: ValueFormatter): ChartTable {
  const total = model.totalsRow ? sumOf(model.columns.map(({ datum }) => datum)) : undefined;
  const all = [...model.columns.map(({ datum }) => datum), ...(total === undefined ? [] : [total])];
  const extras = { coverage: all.some((datum) => datum.coverage !== undefined), note: model.columns.some(({ datum, parts }) => stackNote(model, datum, parts) !== "") };
  const row = stackedRow(model, format, extras);
  return {
    caption: model.title,
    rowHeader: model.periodLabel,
    columns: [...model.series.map((series) => series.label), ...(model.totalColumn ? [TOTAL_HEADER] : []), ...(extras.coverage ? [COVERAGE_HEADER] : []), ...(extras.note ? [NOTE_HEADER] : [])],
    rows: model.columns.map(({ period, datum, parts }) => row(period.key, period.longLabel ?? period.label, datum, parts)),
    ...(total === undefined ? {} : { footer: row("total", TOTAL_HEADER, total, undefined) }),
    annotations: annotationsOf(model, format),
  };
}

function annotationsOf(model: ColumnsOverTimeModel, format: ValueFormatter) {
  // Reference lines first, then markers left to right along the axis, then the notes.
  return [
    ...model.referenceLines.map((line) => ({ key: line.key, header: line.label, text: format(line.value) })),
    ...[...model.markers].sort((a, b) => a.position - b.position).map((marker) => ({ key: marker.key, header: marker.label, text: marker.description })),
    ...model.notes.map((note) => ({ key: note.key, header: note.header, text: note.text })),
  ];
}

export function columnsOverTimeTable(model: ColumnsOverTimeModel, format: ValueFormatter): ChartTable {
  if (model.series.length > 0) return stackedTable(model, format);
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
    annotations: annotationsOf(model, format),
  };
}
