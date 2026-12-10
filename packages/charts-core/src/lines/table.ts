// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { noteOf, valueCell } from "../table/cells.js";
import type { ChartTable, TableCell, TableRow, ValueFormatter } from "../table/chart-table.js";
import { sumOf } from "../value/datum.js";
import { coverageText } from "../value/words.js";
import { startedData, startOf, type LinesModel } from "./model.js";

const COVERAGE_HEADER = "Coverage";
const NOTE_HEADER = "Note";

// The table twin of the lines (charts-core.md §4): a row per period, a cell
// per series, and the optional Coverage and Note columns when any point needs
// them. In a chart of several series the notes say which series they are about.
// Also the small multiples' one table for all their series (W18).
export function linesTable(model: Omit<LinesModel, "kind">, format: ValueFormatter): ChartTable {
  const several = model.series.length > 1;
  // Only the series that have started by this period.
  const at = (index: number) => model.series.flatMap((series) => (index < startOf(series) ? [] : [{ series, datum: series.data[index]! }]));
  const withCoverage = model.series.some((series) => startedData(series).some((datum) => datum.coverage !== undefined));
  // Before its start a series' cell is empty: not applicable, not unknown.
  const seriesCell = (series: (typeof model.series)[number], index: number): TableCell => (index < startOf(series) ? { text: "", state: "note" } : valueCell(series.data[index]!, format));
  // The series' coverage added up: a period's turns, however many series split them.
  const periodCoverage = (index: number): string => {
    const coverage = sumOf(at(index).map(({ datum }) => datum)).coverage;
    return coverage === undefined ? "" : coverageText(coverage, model.coverageNoun);
  };
  const noteText = (index: number) =>
    at(index)
      .flatMap(({ series, datum }) => (noteOf(datum) === "" ? [] : [several ? `${series.label}: ${noteOf(datum)}` : noteOf(datum)]))
      .join("; ");
  const withNote = model.periods.some((_, index) => noteText(index) !== "");
  const coverageCell = (index: number): TableCell => ({
    text:
      model.coverageBy === "period"
        ? periodCoverage(index)
        : at(index)
      .flatMap(({ series, datum }) => (datum.coverage === undefined ? [] : [several ? `${series.label}: ${coverageText(datum.coverage, model.coverageNoun)}` : coverageText(datum.coverage, model.coverageNoun)]))
      .join("; "),
    state: "note",
  });
  const rows = model.periods.map(
    (period, index): TableRow => ({
      key: period.key,
      header: period.longLabel ?? period.label,
      cells: [...model.series.map((series) => seriesCell(series, index)), ...(withCoverage ? [coverageCell(index)] : []), ...(withNote ? [{ text: noteText(index), state: "note" as const }] : [])],
    }),
  );
  return {
    caption: model.title,
    rowHeader: model.periodLabel,
    columns: [...model.series.map((series) => series.label), ...(withCoverage ? [COVERAGE_HEADER] : []), ...(withNote ? [NOTE_HEADER] : [])],
    rows,
    // Reference lines first, then markers left to right along the axis, then the notes.
    annotations: [
      ...model.referenceLines.map((line) => ({ key: line.key, header: line.label, text: format(line.value) })),
      ...[...model.markers].sort((a, b) => a.position - b.position).map((marker) => ({ key: marker.key, header: marker.label, text: marker.description })),
      ...model.notes.map((note) => ({ key: note.key, header: note.header, text: note.text })),
    ],
  };
}
