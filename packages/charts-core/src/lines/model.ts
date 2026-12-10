// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ChartNote, ColumnMarker, ReferenceLine } from "../columns-over-time/model.js";
import { drawnValue, MAX_ABS_VALUE, sumOf, type ChartUnit, type Datum } from "../value/datum.js";
import type { Period } from "../value/align.js";
import { summarize, type ChartSummary } from "../value/summary.js";

// Lines (docs/plans/ledger-v2/charts-core.md §3.3): one to eight series over
// the same ordered periods. A sparkline is this model drawn in a frame with
// no axes and no labels. Unknown points break a line; nothing joins two runs.

export interface LineSeriesInput {
  readonly key: string;
  readonly label: string;
  // One datum per period, in the periods' order.
  readonly data: readonly Datum[];
  // The first period the series applies to (default 0). Before it the series
  // has not started (W19's index before its base period): not unknown but
  // not applicable, so no point, no gap marker and an empty table cell. The
  // data before it is not read.
  readonly start?: number;
}

// The series' index of its first period and its data from there on.
export const startOf = (series: LineSeriesInput): number => series.start ?? 0;
export const startedData = (series: LineSeriesInput): readonly Datum[] => series.data.slice(startOf(series));

export interface LinesInput {
  // Names the chart and captions its table.
  readonly title: string;
  readonly unit: ChartUnit;
  // Heads the table's first column ("Turn", "Day").
  readonly periodLabel: string;
  // What coverage counts; "turn" by default.
  readonly coverageNoun?: string;
  readonly periods: readonly Period[];
  readonly series: readonly LineSeriesInput[];
  readonly referenceLines?: readonly ReferenceLine[];
  // Price changes or events on the axis, as the columns have them (§3.1):
  // 0 is the first period's left edge, the period count the last one's right.
  readonly markers?: readonly ColumnMarker[];
  // After the reference lines and markers in the table's annotations.
  readonly notes?: readonly ChartNote[];
  // "series" (default): the table's Coverage says each series' own. "period":
  // one coverage per period, summed over the series, for series that split
  // the same items (a turn is in one project).
  readonly coverageBy?: "series" | "period";
}

export interface LinesModel {
  readonly kind: "lines";
  readonly title: string;
  readonly unit: ChartUnit;
  readonly periodLabel: string;
  readonly coverageNoun: string;
  readonly periods: readonly Period[];
  readonly series: readonly LineSeriesInput[];
  readonly referenceLines: readonly ReferenceLine[];
  readonly markers: readonly ColumnMarker[];
  readonly notes: readonly ChartNote[];
  readonly coverageBy: "series" | "period";
}

export const MAX_PERIODS = 10_000;
// A chart of lines nobody can tell apart is not a chart.
export const MAX_LINE_SERIES = 8;

function checkText(value: string, what: string): void {
  if (value.trim() === "") throw new RangeError(`${what} cannot be empty`);
}

function checkUnique(keys: readonly string[], what: string): void {
  const seen = new Set<string>();
  for (const key of keys) {
    if (seen.has(key)) throw new RangeError(`${what} key ${key} repeats`);
    seen.add(key);
  }
}

export function lines(input: LinesInput): LinesModel {
  return { kind: "lines", ...checkedLines(input, MAX_LINE_SERIES) };
}

// The checks and defaults every chart of series over periods shares; the
// small multiples (W18) allow more series, each in a chart of its own.
export function checkedLines(input: LinesInput, maxSeries: number): Omit<LinesModel, "kind"> {
  checkText(input.title, "title");
  checkText(input.periodLabel, "periodLabel");
  const coverageNoun = input.coverageNoun ?? "turn";
  checkText(coverageNoun, "coverageNoun");
  if (input.periods.length > MAX_PERIODS) throw new RangeError(`at most ${MAX_PERIODS} periods, got ${input.periods.length}`);
  if (input.series.length < 1 || input.series.length > maxSeries) throw new RangeError(`from 1 to ${maxSeries} series, got ${input.series.length}`);
  checkUnique(input.periods.map((period) => period.key), "period");
  checkUnique(input.series.map((series) => series.key), "series");
  for (const series of input.series) {
    checkText(series.key, "series key");
    checkText(series.label, `series ${series.key} label`);
    if (series.data.length !== input.periods.length) throw new RangeError(`series ${series.key} has ${series.data.length} data for ${input.periods.length} periods`);
    const start = startOf(series);
    if (!Number.isInteger(start) || start < 0 || start > input.periods.length) throw new RangeError(`series ${series.key} start must be an integer from 0 to ${input.periods.length}, got ${start}`);
    for (const datum of startedData(series)) {
      const value = drawnValue(datum);
      // Lines grow from a zero baseline, as the columns do.
      if (value !== null && value < 0) throw new RangeError(`series ${series.key}: values are 0 or more, got ${value}`);
    }
  }
  const referenceLines = input.referenceLines ?? [];
  for (const line of referenceLines) {
    if (!Number.isFinite(line.value) || line.value < 0 || line.value > MAX_ABS_VALUE) {
      throw new RangeError(`reference line ${line.key} must be a finite value from 0 to ${MAX_ABS_VALUE}, got ${line.value}`);
    }
  }
  const markers = input.markers ?? [];
  for (const marker of markers) {
    if (!Number.isFinite(marker.position) || marker.position < 0 || marker.position > input.periods.length) {
      throw new RangeError(`marker ${marker.key} must sit from 0 to ${input.periods.length}, got ${marker.position}`);
    }
    checkText(marker.label, `marker ${marker.key} label`);
  }
  const notes = input.notes ?? [];
  checkUnique([...referenceLines, ...markers, ...notes].map((item) => item.key), "annotation");
  for (const note of notes) checkText(note.text, `note ${note.key}`);
  return { title: input.title, unit: input.unit, periodLabel: input.periodLabel, coverageNoun, periods: input.periods, series: input.series, referenceLines, markers, notes, coverageBy: input.coverageBy ?? "series" };
}

// A running total (W16, charts-core.md §3.3): the sum of every period so far,
// with the rules of sumOf. An unknown period stays unknown, a gap in the
// line, and every total after it, or after a partly known period, is a lower
// bound: partial. Nothing unknown is ever added as 0.
export function runningTotal(data: readonly Datum[]): Datum[] {
  let total: Datum | null = null;
  return data.map((datum) => {
    // sumOf over the previous total and this period is sumOf over the prefix.
    total = total === null ? datum : sumOf([total, datum]);
    return datum.kind === "unknown" ? datum : total;
  });
}

export type LinesSummary = ChartSummary;

// Counts points over every series: a point's key is `series:period`.
export function linesSummary(model: LinesModel): LinesSummary {
  return summarize(model.series.flatMap((series) => series.data.flatMap((datum, index) => (index < startOf(series) ? [] : [{ key: `${series.key}:${model.periods[index]!.key}`, label: `${series.label} ${model.periods[index]!.label}`, datum }]))));
}
