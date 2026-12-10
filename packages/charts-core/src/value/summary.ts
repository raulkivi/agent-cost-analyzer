// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { drawnValue, isIdle, type Datum } from "./datum.js";

// What an accessible name needs to say what a sighted reader sees: the
// size, the peak and how much is partly known or unknown. Renderers word it.
export interface ChartSummary {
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

export interface SummaryItem {
  readonly key: string;
  readonly label: string;
  readonly datum: Datum;
}

export function summarize(items: readonly SummaryItem[]): ChartSummary {
  let peak: ChartSummary["peak"] = null;
  const count = (test: (item: SummaryItem) => boolean) => items.filter(test).length;
  for (const { key, label, datum } of items) {
    const value = drawnValue(datum);
    if (value !== null && (peak === null || value > peak.value)) peak = { key, label, value };
  }
  return {
    count: items.length,
    peak,
    knownCount: count(({ datum }) => datum.kind === "known"),
    partialCount: count(({ datum }) => datum.kind === "partial"),
    unknownCount: count(({ datum }) => datum.kind === "unknown"),
    idleCount: count(({ datum }) => isIdle(datum)),
    estimatedCount: count(({ datum }) => datum.kind !== "unknown" && datum.estimated),
    simulatedCount: count(({ datum }) => datum.simulated),
  };
}
