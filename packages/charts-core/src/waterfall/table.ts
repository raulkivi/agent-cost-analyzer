// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { noteOf } from "../table/cells.js";
import type { ChartTable, TableRow, ValueFormatter } from "../table/chart-table.js";
import { coverageText } from "../value/words.js";
import { waterfallValueText, type WaterfallModel } from "./model.js";

const COVERAGE_HEADER = "Coverage";
const NOTE_HEADER = "Note";

// The table twin of the waterfall (charts-core.md §4): a row per step with
// its figure as the chart writes it (effects signed), and the optional
// Coverage and Note columns when any step needs them.
export function waterfallTable(model: WaterfallModel, format: ValueFormatter): ChartTable {
  const withCoverage = model.steps.some(({ datum }) => datum.coverage !== undefined);
  const withNote = model.steps.some(({ datum }) => noteOf(datum) !== "");
  const rows = model.steps.map(
    (step): TableRow => ({
      key: step.key,
      header: step.label,
      cells: [
        { text: waterfallValueText(step, format), state: step.datum.kind },
        ...(withCoverage ? [{ text: step.datum.coverage === undefined ? "" : coverageText(step.datum.coverage, model.coverageNoun), state: "note" as const }] : []),
        ...(withNote ? [{ text: noteOf(step.datum), state: "note" as const }] : []),
      ],
    }),
  );
  return {
    caption: model.caption,
    rowHeader: model.stepLabel,
    columns: [model.valueLabel, ...(withCoverage ? [COVERAGE_HEADER] : []), ...(withNote ? [NOTE_HEADER] : [])],
    rows,
    annotations: [],
  };
}
