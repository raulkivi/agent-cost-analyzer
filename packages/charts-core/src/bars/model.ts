// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ChartNote, ReferenceLine } from "../columns-over-time/model.js";
import { MAX_ABS_VALUE, type ChartUnit, type Datum } from "../value/datum.js";
import { checkSeries, stackTotal, type StackPart, type StackSeries } from "../value/stack.js";
import { summarize, type ChartSummary } from "../value/summary.js";

// Bars (docs/plans/ledger-v2/charts-core.md §3.4): horizontal bars by
// category, one series or stacked parts, ranked in the caller's order, with
// optional reference lines. Used by the audit, dashboard and compare charts
// and by the replay comparison.

export interface BarRowInput {
  readonly key: string;
  // What the row's label says; also its table row header.
  readonly label: string;
  // Every series has one part; a part the source lacks is `unknown`.
  readonly parts: readonly StackPart[];
}

export interface BarsInput {
  // Names the chart and captions its table.
  readonly title: string;
  readonly unit: ChartUnit;
  // Heads the table's first column ("Category", "Model").
  readonly categoryLabel: string;
  // What coverage counts; "turn" by default.
  readonly coverageNoun?: string;
  // One or more, in stack order, first at the left.
  readonly series: readonly StackSeries[];
  readonly rows: readonly BarRowInput[];
  readonly referenceLines?: readonly ReferenceLine[];
  // After the reference lines in the table's annotations.
  readonly notes?: readonly ChartNote[];
  // A "Total" column in the table; default true.
  readonly totalColumn?: boolean;
  // The parts count the same items (token types of the same turns), so their
  // coverage does not add up to the row's: the row then carries none, and the
  // table says each part's own. Default false (the parts split the items).
  readonly partsOverlap?: boolean;
}

export interface BarRowModel {
  readonly key: string;
  readonly label: string;
  // The total of the row's parts.
  readonly datum: Datum;
  readonly parts: readonly StackPart[];
}

export interface BarsModel {
  readonly kind: "bars";
  readonly title: string;
  readonly unit: ChartUnit;
  readonly categoryLabel: string;
  readonly coverageNoun: string;
  readonly series: readonly StackSeries[];
  readonly rows: readonly BarRowModel[];
  readonly referenceLines: readonly ReferenceLine[];
  readonly notes: readonly ChartNote[];
  readonly totalColumn: boolean;
  readonly partsOverlap: boolean;
}

// More rows than any list can show legibly.
export const MAX_ROWS = 10_000;
// A chart of series nobody can tell apart is not a chart.
export const MAX_SERIES = 12;

function checkText(value: string, what: string): void {
  if (value.trim() === "") throw new RangeError(`${what} cannot be empty`);
}

function checkUniqueKeys(keys: readonly string[], what: string): void {
  const seen = new Set<string>();
  for (const key of keys) {
    if (seen.has(key)) throw new RangeError(`${what} key ${key} repeats`);
    seen.add(key);
  }
}

export function bars(input: BarsInput): BarsModel {
  checkText(input.title, "title");
  checkText(input.categoryLabel, "categoryLabel");
  const coverageNoun = input.coverageNoun ?? "turn";
  checkText(coverageNoun, "coverageNoun");
  if (input.series.length < 1 || input.series.length > MAX_SERIES) throw new RangeError(`from 1 to ${MAX_SERIES} series, got ${input.series.length}`);
  checkSeries(input.series);
  if (input.rows.length > MAX_ROWS) throw new RangeError(`at most ${MAX_ROWS} rows, got ${input.rows.length}`);
  checkUniqueKeys(
    input.rows.map((row) => row.key),
    "row",
  );
  const referenceLines = input.referenceLines ?? [];
  for (const line of referenceLines) {
    if (!Number.isFinite(line.value) || line.value < 0 || line.value > MAX_ABS_VALUE) {
      throw new RangeError(`reference line ${line.key} must be a finite value from 0 to ${MAX_ABS_VALUE}, got ${line.value}`);
    }
  }
  const notes = input.notes ?? [];
  checkUniqueKeys(
    [...referenceLines, ...notes].map((item) => item.key),
    "annotation",
  );
  for (const note of notes) checkText(note.text, `note ${note.key}`);
  return {
    kind: "bars",
    title: input.title,
    unit: input.unit,
    categoryLabel: input.categoryLabel,
    coverageNoun,
    series: input.series,
    rows: input.rows.map((row) => ({ key: row.key, label: row.label, datum: stackTotal(input.series, row.parts, { additiveCoverage: input.partsOverlap !== true }), parts: row.parts })),
    referenceLines,
    notes,
    totalColumn: input.totalColumn !== false,
    partsOverlap: input.partsOverlap === true,
  };
}

export type BarsSummary = ChartSummary;

export function barsSummary(model: BarsModel): BarsSummary {
  return summarize(model.rows.map(({ key, label, datum }) => ({ key, label, datum })));
}
