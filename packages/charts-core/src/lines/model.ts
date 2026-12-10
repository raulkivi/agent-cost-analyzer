// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ChartNote, ReferenceLine } from "../columns-over-time/model.js";
import { drawnValue, MAX_ABS_VALUE, type ChartUnit, type Datum } from "../value/datum.js";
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
}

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
  // After the reference lines in the table's annotations.
  readonly notes?: readonly ChartNote[];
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
  readonly notes: readonly ChartNote[];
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
  checkText(input.title, "title");
  checkText(input.periodLabel, "periodLabel");
  const coverageNoun = input.coverageNoun ?? "turn";
  checkText(coverageNoun, "coverageNoun");
  if (input.periods.length > MAX_PERIODS) throw new RangeError(`at most ${MAX_PERIODS} periods, got ${input.periods.length}`);
  if (input.series.length < 1 || input.series.length > MAX_LINE_SERIES) throw new RangeError(`from 1 to ${MAX_LINE_SERIES} series, got ${input.series.length}`);
  checkUnique(input.periods.map((period) => period.key), "period");
  checkUnique(input.series.map((series) => series.key), "series");
  for (const series of input.series) {
    checkText(series.key, "series key");
    checkText(series.label, `series ${series.key} label`);
    if (series.data.length !== input.periods.length) throw new RangeError(`series ${series.key} has ${series.data.length} data for ${input.periods.length} periods`);
    for (const datum of series.data) {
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
  const notes = input.notes ?? [];
  checkUnique([...referenceLines, ...notes].map((item) => item.key), "annotation");
  for (const note of notes) checkText(note.text, `note ${note.key}`);
  return { kind: "lines", title: input.title, unit: input.unit, periodLabel: input.periodLabel, coverageNoun, periods: input.periods, series: input.series, referenceLines, notes };
}

export type LinesSummary = ChartSummary;

// Counts points over every series: a point's key is `series:period`.
export function linesSummary(model: LinesModel): LinesSummary {
  return summarize(model.series.flatMap((series) => series.data.map((datum, index) => ({ key: `${series.key}:${model.periods[index]!.key}`, label: `${series.label} ${model.periods[index]!.label}`, datum }))));
}
