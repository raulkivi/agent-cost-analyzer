// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { known, unknown, type Datum } from "./datum.js";

// One slot on a category or time axis. `key` is stable (an ISO date, a week
// id, a turn index); `label` is what the axis shows.
export interface Period {
  readonly key: string;
  readonly label: string;
  // The full name for tables and tooltips ("Week of Sep 21, 2026").
  readonly longLabel?: string;
}

// What a period with no entry means. Idle: the source covers it and nothing
// ran, a known 0. Unknown: the source cannot say, so it is a gap.
export type AbsentRule = { readonly absent: "idle" } | { readonly absent: "unknown"; readonly reason: string };

export interface AlignedDatum {
  readonly period: Period;
  readonly datum: Datum;
}

// Puts sparse entries on the full axis, in the axis order. An entry whose
// key is not on the axis is an error, so no figure is silently left out.
export function alignToPeriods(periods: readonly Period[], entries: ReadonlyMap<string, Datum>, rule: AbsentRule): AlignedDatum[] {
  const keys = new Set<string>();
  for (const period of periods) {
    if (keys.has(period.key)) throw new RangeError(`period key ${period.key} repeats`);
    keys.add(period.key);
  }
  for (const key of entries.keys()) {
    if (!keys.has(key)) throw new RangeError(`entry ${key} is not on the axis`);
  }
  const fill = rule.absent === "idle" ? known(0, { coverage: { known: 0, total: 0 } }) : unknown(rule.reason);
  return periods.map((period) => ({ period, datum: entries.get(period.key) ?? fill }));
}
