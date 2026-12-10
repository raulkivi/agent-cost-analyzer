// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { columnsOverTime, known, unknown, type ColumnSlot, type ColumnsOverTimeModel, type ValueFormatter } from "@agent-cost-analyzer/charts-core";
import type { CostRollupViewModel } from "../../view-models/index.js";
import { TwinChart } from "../charts/chart-twin.js";
import { ColumnsChart } from "../charts/columns-chart.js";
import { DAILY_SPEC } from "../charts/daily-spec.js";

// Daily AI Credits: one column per day, drawn from the chart core's columns
// model. An unknown day is a hatched gap, not a zero column (constraint 6).
// The daily rollup carries no AI Credits coverage, so a day is known or
// unknown, never partly known.

type Daily = CostRollupViewModel["daily"];

// The chart's accessible name (A14): role="img" hides each column's <title>
// from assistive tech, so the name carries the size, the peak day and how
// many days are unknown.
export function describeDailyChart(daily: Daily): string {
  const { points } = daily;
  const parts = [`Daily AI Credits, ${points.length} ${points.length === 1 ? "day" : "days"}`];
  const peak = points.reduce<Daily["points"][number] | undefined>((best, point) => (point.value !== null && (best === undefined || point.value > (best.value ?? -Infinity)) ? point : best), undefined);
  if (peak !== undefined) parts.push(`highest ${peak.text} on ${peak.label}`);
  const unknown = points.filter((point) => point.value === null).length;
  if (unknown > 0) parts.push(`${unknown} ${unknown === 1 ? "day" : "days"} unknown`);
  return parts.join("; ");
}

// The daily figures as the core's model; the formatter is the view's own.
export function dailyModel(daily: Daily): ColumnsOverTimeModel {
  return columnsOverTime({
    title: "Daily AI Credits",
    unit: "AI_CREDITS",
    periodLabel: "Day",
    valueLabel: "AI Credits",
    columns: daily.points.map((point) => ({
      period: { key: point.date, label: point.label },
      datum: point.value === null ? unknown("no AI Credits recorded for this day") : known(point.value),
    })),
  });
}

export function DailyChart({ daily, formatValue }: { daily: Daily; formatValue: ValueFormatter }) {
  const { points } = daily;
  if (points.length === 0) return <p className="text-muted chart-empty">No days in this period.</p>;
  const model = dailyModel(daily);
  const slotTitle = (slot: ColumnSlot, index: number) => `${points[index]!.label}: ${slot.kind === "unknown" ? "Unknown" : `${points[index]!.text} AI Credits`}`;
  return (
    <TwinChart model={model} format={formatValue}>
      <ColumnsChart model={model} format={formatValue} spec={DAILY_SPEC} name={describeDailyChart(daily)} slotTitle={slotTitle} />
    </TwinChart>
  );
}
