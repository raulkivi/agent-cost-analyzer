// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { columnsOverTime, known, partial, toTable, unknown, type ColumnSlot, type ColumnsOverTimeModel, type ValueFormatter } from "@agent-cost-analyzer/charts-core";
import type { AuditRollupViewModel } from "../../view-models/index.js";
import { useTableToggle } from "../charts/chart-twin.js";
import { ColumnsChart } from "../charts/columns-chart.js";
import { DAILY_SPEC } from "../charts/daily-spec.js";
import { formatFromTexts } from "../charts/format.js";

// Failed calls per day: one column per day, drawn from the chart core's
// columns model. A day with no known outcome is a hatched gap, not a zero
// column (constraint 6); a day with some outcomes unknown is partly known and
// carries a remainder marker. Each column's value is in its <title> and the
// chart's name carries the peak, so no figure is color or height alone.

type Daily = AuditRollupViewModel["daily"];

const callsText = (text: string) => `${text} failed ${text === "1" ? "call" : "calls"}`;

export function describeFailedPerDay(daily: Daily): string {
  const { points } = daily;
  const parts = [`Failed calls per day, ${points.length} ${points.length === 1 ? "day" : "days"}`];
  const peak = points.reduce<Daily["points"][number] | undefined>((best, point) => (point.value !== null && (best === undefined || point.value > (best.value ?? -Infinity)) ? point : best), undefined);
  if (peak !== undefined) parts.push(`most ${peak.text} on ${peak.label}`);
  const unknown = points.filter((point) => point.value === null).length;
  if (unknown > 0) parts.push(`${unknown} ${unknown === 1 ? "day" : "days"} unknown`);
  return parts.join("; ");
}

export function failedPerDayModel(daily: Daily): ColumnsOverTimeModel {
  return columnsOverTime({
    title: "Failed calls per day",
    unit: "count",
    periodLabel: "Day",
    valueLabel: "Failed calls",
    coverageNoun: "call",
    columns: daily.points.map((point, index) => ({
      period: { key: `${index}`, label: point.label },
      datum: point.value === null ? unknown("no call that day has a known outcome") : point.outcomes === undefined ? known(point.value) : partial(point.value, { coverage: point.outcomes }),
    })),
  });
}

interface PanelProps {
  model: ColumnsOverTimeModel;
  format: ValueFormatter;
  name: string;
  slotTitle: (slot: ColumnSlot, index: number) => string;
}

// The section: its head with the "View as table" toggle, the chart and the table the toggle opens (A32).
export function FailedPerDayPanel({ model, format, name, slotTitle }: PanelProps) {
  const { button, panel } = useTableToggle(toTable(model, format), "au-table-toggle");
  return (
    <section className="view-section" aria-label="Failed calls per day">
      <div className="view-section-head">
        <h2>Failed calls per day</h2>
        <span className="text-muted">error, interrupted and denied</span>
        {button}
      </div>
      <ColumnsChart model={model} format={format} spec={DAILY_SPEC} name={name} slotTitle={slotTitle} />
      {panel}
    </section>
  );
}

export function FailedPerDay({ daily }: { daily: Daily }) {
  const { points } = daily;
  const model = failedPerDayModel(daily);
  const format = formatFromTexts([[0, "0"], ...points.flatMap((point) => (point.value === null ? [] : [[point.value, point.text] as const]))]);
  const slotTitle = (slot: ColumnSlot, index: number) => {
    const point = points[index]!;
    if (slot.kind === "unknown") return `${point.label}: Unknown`;
    return `${point.label}: ${callsText(point.text)}`;
  };
  return <FailedPerDayPanel model={model} format={format} name={describeFailedPerDay(daily)} slotTitle={slotTitle} />;
}
