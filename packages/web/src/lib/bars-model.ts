// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { holdsBetweenTurns } from "@agent-cost-analyzer/domain";
import { bars, fromCoverage, known, partial, unknown, type BarsModel, type ChartUnit, type Datum } from "@agent-cost-analyzer/charts-core";
import type { LegendItem } from "../charts/chart-parts.js";

export interface ValueRow {
  key: string;
  label: string;
  // By series id. A series a row has no value for is an unknown part, never a 0.
  values: Readonly<Record<string, number | undefined>>;
}

// Ranked rows of counts or amounts as a bars model: each value a known
// figure, a missing one an unknown part. For the charts whose figures are
// complete counts (tool calls, failures, programs); a chart with partly
// known figures builds its parts itself with `partial` or `fromCoverage`.
export function valueBarsModel(input: { title: string; series: readonly LegendItem[]; rows: readonly ValueRow[]; unit?: ChartUnit; categoryLabel?: string; coverageNoun?: string }): BarsModel {
  return bars({
    title: input.title,
    unit: input.unit ?? "count",
    categoryLabel: input.categoryLabel ?? "Category",
    ...(input.coverageNoun === undefined ? {} : { coverageNoun: input.coverageNoun }),
    series: input.series.map((series) => ({ key: series.id, label: series.label })),
    rows: input.rows.map((row) => ({
      key: row.key,
      label: row.label,
      parts: input.series.map((series) => {
        const value = row.values[series.id];
        return { series: series.id, datum: value === undefined ? unknown("Not reported for this row") : known(value) };
      }),
    })),
  });
}

interface Counted {
  readonly knownTurns: number;
  readonly turns: number;
  // Sessions whose spend between turns the total holds (owner's decisions,
  // 2026-12-16): a known amount over no turn.
  readonly betweenTurnsSessions?: number | undefined;
}

// One bar's figure from a total over turns: known when every turn is, partial
// when some are, unknown when none is (never a 0). `value` is null when no
// turn is known.
export function turnsDatum(value: number | null, counted: Counted, reason: string): Datum {
  // A fully known row says nothing about coverage, as today's tables do.
  if (counted.turns > 0 && counted.knownTurns === counted.turns && value !== null) return known(value);
  if (holdsBetweenTurns(counted) && value !== null) {
    if (counted.knownTurns === counted.turns) return known(value);
    // A lower bound: each session's spend between turns counts as one known
    // item beside the turns, so the coverage is never "none known".
    const sessions = counted.betweenTurnsSessions!;
    return partial(value, { coverage: { known: counted.knownTurns + sessions, total: counted.turns + sessions } });
  }
  return fromCoverage({ value: counted.knownTurns > 0 ? value : null, known: counted.knownTurns, total: counted.turns, reason });
}

// Rows of one series from totals over turns, in the order given.
export function turnsBarsModel(input: { title: string; series: LegendItem; unit: ChartUnit; rows: readonly { key: string; label: string; datum: Datum }[]; categoryLabel?: string }): BarsModel {
  return bars({
    title: input.title,
    unit: input.unit,
    categoryLabel: input.categoryLabel ?? "Category",
    coverageNoun: "turn",
    series: [{ key: input.series.id, label: input.series.label }],
    rows: input.rows.map((row) => ({ key: row.key, label: row.label, parts: [{ series: input.series.id, datum: row.datum }] })),
  });
}
