// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { columnsOverTime, type ColumnsOverTimeModel } from "../columns-over-time/model.js";
import { known, partial, unknown, type Datum } from "../value/datum.js";

// The standard fixture of the renderer contract: every kind of period once
// or more, an unknown first period and last period, a run of two adjacent
// unknown periods and an idle day, so a renderer cannot pass by luck.
const PERIODS: readonly (readonly [string, Datum])[] = [
  ["2026-10-01", unknown("No AI Credits recorded for these turns", { coverage: { known: 0, total: 3 } })],
  ["2026-10-02", known(5, { coverage: { known: 2, total: 2 } })],
  ["2026-10-03", partial(2.5, { coverage: { known: 21, total: 23 } })],
  ["2026-10-04", unknown("No AI Credits recorded for these turns", { coverage: { known: 0, total: 4 } })],
  ["2026-10-05", unknown("The log has no usage for these turns")],
  ["2026-10-06", known(0, { coverage: { known: 0, total: 0 } })],
  ["2026-10-07", known(3.5, { coverage: { known: 1, total: 1 } })],
  ["2026-10-08", partial(1.25, { coverage: { known: 1, total: 2 } })],
  ["2026-10-09", unknown("No AI Credits recorded for these turns", { coverage: { known: 0, total: 1 } })],
];

export function contractColumnsModel(): ColumnsOverTimeModel {
  return columnsOverTime({
    title: "AI Credits by day",
    unit: "AI_CREDITS",
    periodLabel: "Day",
    valueLabel: "AI Credits",
    columns: PERIODS.map(([key, datum]) => ({ period: { key, label: key.slice(5) }, datum })),
  });
}

// Not a plain `toFixed`: a renderer that formats a number itself writes
// something else, and rule D7 sees it.
export const contractFormat = (value: number): string => `${value.toFixed(2)} cr`;
