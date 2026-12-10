// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { known, partial, unknown } from "../value/datum.js";
import { columnsOverTime, type ColumnsOverTimeInput } from "./model.js";

// Test fixtures: AI Credits by day with one period of each kind the rule
// names (known, partly known, unknown) plus an idle day.
export const DAYS: ColumnsOverTimeInput = {
  title: "AI Credits by day",
  unit: "AI_CREDITS",
  periodLabel: "Day",
  valueLabel: "AI Credits",
  columns: [
    { period: { key: "2026-10-09", label: "10-09" }, datum: known(5, { coverage: { known: 2, total: 2 } }) },
    { period: { key: "2026-10-10", label: "10-10" }, datum: partial(2.5, { coverage: { known: 21, total: 23 } }) },
    { period: { key: "2026-10-11", label: "10-11" }, datum: unknown("No AI Credits recorded for these turns", { coverage: { known: 0, total: 4 } }) },
    { period: { key: "2026-10-12", label: "10-12" }, datum: known(0, { coverage: { known: 0, total: 0 } }) },
  ],
};

export const daysModel = () => columnsOverTime(DAYS);
