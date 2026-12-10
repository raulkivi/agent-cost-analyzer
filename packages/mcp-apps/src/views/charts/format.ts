// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ValueFormatter } from "@agent-cost-analyzer/charts-core";

// The view models carry each figure already formatted (their own formatter
// wrote it), but the core's table and axis ask for a formatter. This one
// answers with the text the model wrote for that value, so the chart, its
// tooltips and its table cannot round differently. Later entries win.
export function formatFromTexts(entries: Iterable<readonly [number, string]>): ValueFormatter {
  const texts = new Map(entries);
  return (value) => texts.get(value) ?? String(value);
}
