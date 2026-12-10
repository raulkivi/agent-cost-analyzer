// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { bars, known, unknown, type BarsModel } from "@agent-cost-analyzer/charts-core";
import type { Currency } from "@agent-cost-analyzer/domain";

export const MEASURED_KEY = "measured";

export interface ReplayBarInput {
  key: string;
  label: string;
  // null when unknown: an unknown row, never a 0-length bar.
  value: number | null;
  isMeasuredModel: boolean;
  // Why there is no total.
  unknownReason?: string;
}

// The replay comparison (W26) as a chart-core model: one series, a row per
// model and the session's measured total as a reference line. An unknown
// measured total is no line; the table says so in a note instead.
export function replayBarsModel(input: { title: string; unit: Currency; bars: readonly ReplayBarInput[]; measured: number | null }): BarsModel {
  return bars({
    title: input.title,
    unit: input.unit,
    categoryLabel: "Model",
    series: [{ key: "total", label: "Simulated total" }],
    totalColumn: false,
    rows: input.bars.map((bar) => ({
      key: bar.key,
      label: bar.isMeasuredModel ? `${bar.label} (measured model)` : bar.label,
      parts: [{ series: "total", datum: bar.value === null ? unknown(bar.unknownReason ?? "no simulated total") : known(bar.value) }],
    })),
    referenceLines: input.measured === null ? [] : [{ key: MEASURED_KEY, label: "Measured", value: input.measured }],
    notes: input.measured === null ? [{ key: MEASURED_KEY, header: "Measured", text: "unknown" }] : [],
  });
}
