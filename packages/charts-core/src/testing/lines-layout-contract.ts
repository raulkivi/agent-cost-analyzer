// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { LinesLayout, LineRun } from "../lines/layout.js";
import { startOf, type LinesModel } from "../lines/model.js";
import { toTable } from "../table/to-table.js";
import { UNKNOWN_TEXT } from "../value/words.js";
import { checkMarkers, checkReferenceLines, numbersIn } from "./columns-layout-contract.js";

// Rules L1 to L7 of the renderer contract (docs/plans/ledger-v2/charts-core.md
// §5) for the lines, over a model and its layout. Pure: it returns the
// violations, one line each starting with the rule's number. A point is one
// series' figure for one period; a line has points where the columns have slots.

const TOLERANCE = 1e-9;
const span = (from: number, to: number) => `${from}-${to}`;

export function checkLinesLayout(model: LinesModel, layout: LinesLayout): string[] {
  const violations: string[] = [];

  model.series.forEach((series, at) => {
    const drawn = layout.series[at];
    if (drawn === undefined || drawn.key !== series.key) {
      violations.push(`L1: series ${at} is not ${series.key}`);
      return;
    }
    // L1: every unknown datum is an unknown point with no position, and no other datum is.
    // Before its start a series has no point at all: it has not started, which is not unknown.
    const start = startOf(series);
    if (drawn.points.length !== series.data.length - start) violations.push(`L1: ${series.key} has ${drawn.points.length} points for ${series.data.length - start} periods from its start ${start}`);
    series.data.forEach((datum, index) => {
      if (index < start) return;
      const point = drawn.points[index - start];
      const period = model.periods[index]!.key;
      if (point === undefined || point.key !== period) {
        violations.push(`L1: point ${index} of ${series.key} is not period ${period}`);
      } else if (datum.kind === "unknown") {
        if (point.kind !== "unknown") violations.push(`L1: unknown period ${period} of ${series.key} is a ${point.kind} point`);
        else if ("x" in point || "y" in point) violations.push(`L1: unknown period ${period} of ${series.key} is drawn at a position`);
      } else if (point.kind === "unknown") {
        violations.push(`L1: ${datum.kind} period ${period} of ${series.key} is an unknown point`);
      }
    });

    // L3: every partial point sits inside the plot, where its remainder marker is drawn.
    for (const point of drawn.points) {
      if (point.kind !== "partial") continue;
      const inside = point.x >= -TOLERANCE && point.x <= layout.width + TOLERANCE && point.y >= -TOLERANCE && point.y <= layout.height + TOLERANCE;
      if (!inside) violations.push(`L3: the partial point ${point.key} of ${series.key} is outside the plot`);
    }

    // L6: the runs are the maximal sequences of points that are not unknown, in order; a run of one is a dot.
    const want: [number, number][] = [];
    series.data.forEach((datum, index) => {
      if (index < start || datum.kind === "unknown") return;
      const previous = want[want.length - 1];
      if (previous !== undefined && previous[1] === index - 1) previous[1] = index;
      else want.push([index, index]);
    });
    const got = drawn.runs.map((run) => span(run.from, run.to));
    const wanted = want.map(([from, to]) => span(from, to));
    if (got.join(", ") !== wanted.join(", ")) violations.push(`L6: ${series.key} has runs [${got.join(", ")}], expected [${wanted.join(", ")}]`);
    else drawn.runs.forEach((run) => checkRun(series.key, run, violations));
  });

  // L2: each unknown point of a series is in exactly one of its gap markers, which says "unknown" and has area.
  model.series.forEach((series, at) => {
    const drawn = layout.series[at];
    if (drawn === undefined) return;
    const own = layout.gaps.filter((gap) => gap.series === series.key);
    for (const point of drawn.points) {
      const holders = own.filter((gap) => gap.keys.includes(point.key));
      if (point.kind === "unknown" && holders.length !== 1) violations.push(`L2: unknown point ${point.id} is in ${holders.length} gap markers`);
      if (point.kind !== "unknown" && holders.length > 0) violations.push(`L2: ${point.kind} point ${point.id} is in a gap marker`);
    }
    for (const gap of own) {
      if (!(gap.rect.width > 0 && gap.rect.height > 0)) violations.push(`L2: the gap marker of ${series.key} at ${gap.from} has no area`);
      if (gap.from < startOf(series)) violations.push(`L2: a gap marker of ${series.key} starts at ${gap.from}, before the series' start ${startOf(series)}`);
    }
  });
  for (const gap of layout.gaps) {
    if (gap.label !== UNKNOWN_TEXT) violations.push(`L2: a gap marker is labeled "${String(gap.label)}", not "${UNKNOWN_TEXT}"`);
  }

  // L4: no NaN or infinity anywhere in the layout.
  const numbers: string[] = [];
  numbersIn(layout, "layout", numbers);
  violations.push(...numbers.map((line) => `L4: ${line}`));

  // L5: the table has the periods' keys in order, and each series' cell states its point's kind; before the series' start, an empty note.
  const rows = toTable(model, String).rows;
  // Each series' points are the rows from its start on.
  const misordered = layout.series.find((series, at) => {
    const rowKeys = rows.slice(startOf(model.series[at] ?? { key: "", label: "", data: [] })).map((row) => row.key);
    return rowKeys.join("\n") !== series.points.map((point) => point.key).join("\n");
  });
  if (rows.length !== model.periods.length || misordered !== undefined) {
    violations.push(`L5: table rows [${rows.map((row) => row.key).join(", ")}] differ from points [${(misordered ?? layout.series[0])?.points.map((point) => point.key).join(", ") ?? ""}]`);
  } else {
    rows.forEach((row, index) => {
      layout.series.forEach((series, at) => {
        const cell = row.cells[at];
        const start = startOf(model.series[at]!);
        if (index < start) {
          if (cell?.state !== "note" || cell.text !== "") violations.push(`L5: the cell of ${row.key} for ${series.key}, before its start, is not empty`);
          return;
        }
        const kind = series.points[index - start]?.kind;
        if (cell?.state !== kind) violations.push(`L5: the cell of ${row.key} for ${series.key} is ${String(cell?.state)}, its point ${String(kind)}`);
      });
    });
  }

  violations.push(...checkReferenceLines(model, layout, layout.height));
  violations.push(...checkMarkers(model, layout));
  return violations;
}

function checkRun(series: string, run: LineRun, violations: string[]): void {
  const name = span(run.from, run.to);
  if (run.points.length === 1 && !run.dot) violations.push(`L6: the run ${name} of ${series} has one point and is not a dot`);
  if (run.points.length > 1 && run.dot) violations.push(`L6: the run ${name} of ${series} has several points and is a dot`);
  const indices = run.points.map((point) => point.index);
  if (indices.some((index, at) => index !== run.from + at)) violations.push(`L6: the run ${name} of ${series} is not in period order`);
}
