// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { AlignedDatum, Period } from "../value/align.js";
import { drawnValue, isIdle, MAX_ABS_VALUE, type ChartUnit } from "../value/datum.js";
import { checkSeries, stackTotal, type StackPart, type StackSeries } from "../value/stack.js";

// Columns over time (docs/plans/ledger-v2/charts-core.md §3.1): one measure
// per period as columns from a zero baseline, each period known, partly
// known or unknown. Used by TrendColumns, the cost time chart's columns mode
// and the chat views' per-day and per-turn column charts.

// A horizontal rule across the plot at a value ("Measured", the indexed 100).
export interface ReferenceLine {
  readonly key: string;
  readonly value: number;
  readonly label: string;
}

// A mark at a point along the periods (a price change, a compaction).
export interface ColumnMarker {
  readonly key: string;
  // Along the periods: 0 is the left edge of the first, `count` the right edge of the last.
  readonly position: number;
  // The short tag the chart shows.
  readonly label: string;
  // The whole sentence, for the table and the accessible name.
  readonly description: string;
  // The renderer's styling hook ("documented", "observed", "event").
  readonly kind: string;
}

// The second column form (§3.2): a period split into the chart's series.
export interface StackedPeriod {
  readonly period: Period;
  readonly parts: readonly StackPart[];
}

// A column as the model keeps it: its figure (for a stacked column, the total
// of its parts) and, when stacked, the parts.
export interface ModelColumn extends AlignedDatum {
  readonly parts?: readonly StackPart[];
}

// A statement about what the chart leaves out, said once under the table
// ("12 calls have no time and are not on the axis").
export interface ChartNote {
  readonly key: string;
  readonly header: string;
  readonly text: string;
}

export interface ColumnsOverTimeInput {
  // Names the chart and captions its table.
  readonly title: string;
  readonly unit: ChartUnit;
  // Heads the table's first column ("Day", "Turn").
  readonly periodLabel: string;
  // Heads the value column ("AI Credits").
  readonly valueLabel: string;
  // What coverage counts; "turn" by default.
  readonly coverageNoun?: string;
  // All of one form: `{ period, datum }`, or `{ period, parts }` with `series`.
  readonly columns: readonly (AlignedDatum | StackedPeriod)[];
  // The stack order, bottom first. Present exactly when the columns have parts.
  readonly series?: readonly StackSeries[];
  readonly referenceLines?: readonly ReferenceLine[];
  readonly markers?: readonly ColumnMarker[];
  // After the markers in the table's annotations.
  readonly notes?: readonly ChartNote[];
  // Add a totals footer to the table.
  readonly totalsRow?: boolean;
  // Add a "Total" column to a stacked chart's table; default false.
  readonly totalColumn?: boolean;
}

export interface ColumnsOverTimeModel {
  readonly kind: "columns-over-time";
  readonly title: string;
  readonly unit: ChartUnit;
  readonly periodLabel: string;
  readonly valueLabel: string;
  readonly coverageNoun: string;
  readonly columns: readonly ModelColumn[];
  // Empty for a chart of one series; otherwise every column has parts.
  readonly series: readonly StackSeries[];
  readonly referenceLines: readonly ReferenceLine[];
  readonly markers: readonly ColumnMarker[];
  readonly notes: readonly ChartNote[];
  readonly totalsRow: boolean;
  readonly totalColumn: boolean;
}

// More columns than any axis can show legibly, even scrolled.
export const MAX_COLUMNS = 10_000;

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

export function columnsOverTime(input: ColumnsOverTimeInput): ColumnsOverTimeModel {
  checkText(input.title, "title");
  checkText(input.periodLabel, "periodLabel");
  checkText(input.valueLabel, "valueLabel");
  const coverageNoun = input.coverageNoun ?? "turn";
  checkText(coverageNoun, "coverageNoun");
  if (input.columns.length > MAX_COLUMNS) throw new RangeError(`at most ${MAX_COLUMNS} columns, got ${input.columns.length}`);
  checkUniqueKeys(
    input.columns.map(({ period }) => period.key),
    "period",
  );
  const series = input.series ?? [];
  const stacked = input.columns.filter((column) => "parts" in column).length;
  if (stacked > 0 && stacked !== input.columns.length) throw new RangeError("every column has parts, or none does");
  if (stacked === 0 && input.columns.length > 0 && series.length > 0) throw new RangeError("series without stacked columns");
  checkSeries(series);
  if (stacked > 0 && series.length === 0) throw new RangeError("stacked columns need series");
  const columns = input.columns.map((column): ModelColumn => ("parts" in column ? { period: column.period, datum: stackTotal(series, column.parts), parts: column.parts } : column));
  for (const { period, datum } of columns) {
    const value = drawnValue(datum);
    if (value !== null && value < 0) throw new RangeError(`period ${period.key}: columns grow from a zero baseline, got ${value}`);
  }
  const referenceLines = input.referenceLines ?? [];
  checkUniqueKeys(
    referenceLines.map((line) => line.key),
    "reference line",
  );
  for (const line of referenceLines) {
    if (!Number.isFinite(line.value) || line.value < 0 || line.value > MAX_ABS_VALUE) {
      throw new RangeError(`reference line ${line.key} must be a finite value from 0 to ${MAX_ABS_VALUE}, got ${line.value}`);
    }
  }
  const markers = input.markers ?? [];
  checkUniqueKeys(
    markers.map((marker) => marker.key),
    "marker",
  );
  for (const marker of markers) {
    if (!Number.isFinite(marker.position) || marker.position < 0 || marker.position > input.columns.length) {
      throw new RangeError(`marker ${marker.key} must sit from 0 to ${input.columns.length}, got ${marker.position}`);
    }
  }
  const notes = input.notes ?? [];
  checkUniqueKeys(
    [...referenceLines, ...markers, ...notes].map((item) => item.key),
    "annotation",
  );
  for (const note of notes) checkText(note.text, `note ${note.key}`);
  return {
    kind: "columns-over-time",
    title: input.title,
    unit: input.unit,
    periodLabel: input.periodLabel,
    valueLabel: input.valueLabel,
    coverageNoun,
    columns,
    series,
    referenceLines,
    markers,
    notes,
    totalsRow: input.totalsRow === true,
    totalColumn: input.totalColumn === true,
  };
}

// What an accessible name needs to say what a sighted reader sees: the
// size, the peak and how much is partly known or unknown. Renderers word it.
export interface ColumnsOverTimeSummary {
  readonly count: number;
  // The highest drawn figure (the first of equal ones); null when none is known.
  readonly peak: { readonly key: string; readonly label: string; readonly value: number } | null;
  readonly knownCount: number;
  readonly partialCount: number;
  readonly unknownCount: number;
  readonly idleCount: number;
  readonly estimatedCount: number;
  readonly simulatedCount: number;
}

export function columnsOverTimeSummary(model: ColumnsOverTimeModel): ColumnsOverTimeSummary {
  let peak: ColumnsOverTimeSummary["peak"] = null;
  const count = (test: (column: AlignedDatum) => boolean) => model.columns.filter(test).length;
  for (const { period, datum } of model.columns) {
    const value = drawnValue(datum);
    if (value !== null && (peak === null || value > peak.value)) peak = { key: period.key, label: period.label, value };
  }
  return {
    count: model.columns.length,
    peak,
    knownCount: count(({ datum }) => datum.kind === "known"),
    partialCount: count(({ datum }) => datum.kind === "partial"),
    unknownCount: count(({ datum }) => datum.kind === "unknown"),
    idleCount: count(({ datum }) => isIdle(datum)),
    estimatedCount: count(({ datum }) => datum.kind !== "unknown" && datum.estimated),
    simulatedCount: count(({ datum }) => datum.simulated),
  };
}
