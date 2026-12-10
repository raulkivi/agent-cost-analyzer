// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { noteOf, valueCell } from "../table/cells.js";
import type { ChartTable, TableCell, TableRow, ValueFormatter } from "../table/chart-table.js";
import { coverageText } from "../value/words.js";
import type { LinesModel } from "./model.js";

const COVERAGE_HEADER = "Coverage";
const NOTE_HEADER = "Note";

// The table twin of the lines (charts-core.md §4): a row per period, a cell
// per series, and the optional Coverage and Note columns when any point needs
// them. In a chart of several series the notes say which series they are about.
export function linesTable(model: LinesModel, format: ValueFormatter): ChartTable {
  const several = model.series.length > 1;
  const at = (index: number) => model.series.map((series) => ({ series, datum: series.data[index]! }));
  const withCoverage = model.series.some((series) => series.data.some((datum) => datum.coverage !== undefined));
  const noteText = (index: number) =>
    at(index)
      .flatMap(({ series, datum }) => (noteOf(datum) === "" ? [] : [several ? `${series.label}: ${noteOf(datum)}` : noteOf(datum)]))
      .join("; ");
  const withNote = model.periods.some((_, index) => noteText(index) !== "");
  const coverageCell = (index: number): TableCell => ({
    text: at(index)
      .flatMap(({ series, datum }) => (datum.coverage === undefined ? [] : [several ? `${series.label}: ${coverageText(datum.coverage, model.coverageNoun)}` : coverageText(datum.coverage, model.coverageNoun)]))
      .join("; "),
    state: "note",
  });
  const rows = model.periods.map(
    (period, index): TableRow => ({
      key: period.key,
      header: period.longLabel ?? period.label,
      cells: [...at(index).map(({ datum }) => valueCell(datum, format)), ...(withCoverage ? [coverageCell(index)] : []), ...(withNote ? [{ text: noteText(index), state: "note" as const }] : [])],
    }),
  );
  return {
    caption: model.title,
    rowHeader: model.periodLabel,
    columns: [...model.series.map((series) => series.label), ...(withCoverage ? [COVERAGE_HEADER] : []), ...(withNote ? [NOTE_HEADER] : [])],
    rows,
    annotations: [...model.referenceLines.map((line) => ({ key: line.key, header: line.label, text: format(line.value) })), ...model.notes.map((note) => ({ key: note.key, header: note.header, text: note.text }))],
  };
}
