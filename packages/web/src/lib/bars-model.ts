// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { bars, known, unknown, type BarsModel, type ChartUnit } from "@agent-cost-analyzer/charts-core";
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
