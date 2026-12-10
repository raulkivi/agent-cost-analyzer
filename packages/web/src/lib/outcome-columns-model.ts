// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { columnsOverTime, known, type ChartNote, type ColumnsOverTimeModel } from "@agent-cost-analyzer/charts-core";
import { STATUS_META, STATUS_ORDER, type ChartedStatus } from "./audit-format.js";

export interface OutcomeColumn {
  key: string;
  label: string;
  counts: Record<ChartedStatus, number>;
}

// The tool-call outcome columns (W02, W06) as a chart-core model. The audit
// counts every call's outcome, "unknown" included, so each count is a known
// figure: an unknown outcome is a category of its own, never missing data.
export function outcomeColumnsModel(input: { title: string; periodLabel: string; columns: readonly OutcomeColumn[]; notes?: readonly ChartNote[] }): ColumnsOverTimeModel {
  return columnsOverTime({
    title: input.title,
    unit: "count",
    periodLabel: input.periodLabel,
    valueLabel: "Tool calls",
    coverageNoun: "call",
    series: STATUS_ORDER.map((status) => ({ key: status, label: STATUS_META[status].label })),
    columns: input.columns.map((column) => ({
      period: { key: column.key, label: column.label },
      parts: STATUS_ORDER.map((status) => ({ series: status, datum: known(column.counts[status]) })),
    })),
    ...(input.notes === undefined ? {} : { notes: input.notes }),
  });
}
