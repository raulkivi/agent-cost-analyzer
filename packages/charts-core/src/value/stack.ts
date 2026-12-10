// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { drawnValue, sumOf, type Datum } from "./datum.js";

// Stacked parts (docs/plans/ledger-v2/charts-core.md §2, §3.2, §3.4): a
// column or a bar is split into the chart's series, in the series order. Used
// by the stacked columns and by the bars.

export interface StackSeries {
  readonly key: string;
  readonly label: string;
}

// One series' share of a column or row. Unknown stays unknown: it draws no
// segment and makes the total partial, never a total that counts it as 0.
export interface StackPart {
  readonly series: string;
  readonly datum: Datum;
}

export function checkSeries(series: readonly StackSeries[]): void {
  const seen = new Set<string>();
  for (const { key, label } of series) {
    if (key.trim() === "" || label.trim() === "") throw new RangeError("a series needs a key and a label");
    if (seen.has(key)) throw new RangeError(`series key ${key} repeats`);
    seen.add(key);
  }
}

// The total of one column's parts. Every series has exactly one part (a part
// the source lacks is `unknown`, said by the caller), and a part is 0 or more
// because stacks grow from a zero baseline.
export function stackTotal(series: readonly StackSeries[], parts: readonly StackPart[]): Datum {
  checkSeries(series);
  const keys = new Set(series.map((item) => item.key));
  const seen = new Set<string>();
  for (const part of parts) {
    if (!keys.has(part.series)) throw new RangeError(`part of series ${part.series}, which the chart does not have`);
    if (seen.has(part.series)) throw new RangeError(`series ${part.series} has two parts`);
    seen.add(part.series);
    const value = drawnValue(part.datum);
    if (value !== null && value < 0) throw new RangeError(`series ${part.series}: stacks grow from a zero baseline, got ${value}`);
  }
  for (const key of keys) {
    if (!seen.has(key)) throw new RangeError(`series ${key} has no part`);
  }
  return sumOf(parts.map((part) => part.datum));
}
