// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { bars, type BarsModel } from "../bars/model.js";
import { columnsOverTime, type ColumnsOverTimeModel } from "../columns-over-time/model.js";
import { lines, type LinesModel } from "../lines/model.js";
import { partition, type PartitionModel } from "../partition/model.js";
import { timeline, type TimelineModel } from "../timeline/model.js";
import { known, partial, unknown, type Datum } from "../value/datum.js";
import type { StackPart } from "../value/stack.js";
import { waterfall, type WaterfallModel } from "../waterfall/model.js";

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

// The columns fixture with price markers (W15): one on the axis' left edge,
// one inside a period, one on the right edge.
export function contractMarkedColumnsModel(): ColumnsOverTimeModel {
  const base = contractColumnsModel();
  return columnsOverTime({
    title: base.title,
    unit: base.unit,
    periodLabel: base.periodLabel,
    valueLabel: base.valueLabel,
    columns: base.columns.map(({ period, datum }) => ({ period, datum })),
    markers: [
      { key: "start", position: 0, label: "Price change Oct 1", description: "model-a: input 2.00 to 1.00 per million tokens", kind: "documented" },
      { key: "price", position: 2.5, label: "Price change Oct 3", description: "model-b: output 8.00 to 4.00 per million tokens", kind: "documented" },
      { key: "end", position: base.columns.length, label: "Observed change Oct 9", description: "model-c: billed 12% above the price book", kind: "observed" },
    ],
  });
}

// Not a plain `toFixed`: a renderer that formats a number itself writes
// something else, and rule D7 sees it.
export const contractFormat = (value: number): string => `${value.toFixed(2)} cr`;

// The stacked columns' fixture: whole columns, a column with an unknown part
// (partial), a partly known part, a column of zeros, a column with no known
// part (a gap) and a run of two of them, first and last included.
const STACK_SERIES = [
  { key: "success", label: "Succeeded" },
  { key: "error", label: "Failed" },
  { key: "unknown", label: "Unknown" },
] as const;
const parts = (success: Datum, error: Datum, other: Datum): StackPart[] => [
  { series: "success", datum: success },
  { series: "error", datum: error },
  { series: "unknown", datum: other },
];
const NOTHING = unknown("No outcome recorded");
const STACKED: readonly (readonly [string, StackPart[]])[] = [
  ["2026-10-01", parts(NOTHING, NOTHING, NOTHING)],
  ["2026-10-02", parts(known(5), known(2), known(1))],
  ["2026-10-03", parts(known(4), NOTHING, known(1))],
  ["2026-10-04", parts(known(0), known(0), known(0))],
  ["2026-10-05", parts(NOTHING, NOTHING, NOTHING)],
  ["2026-10-06", parts(NOTHING, NOTHING, NOTHING)],
  ["2026-10-07", parts(known(3), partial(2, { coverage: { known: 2, total: 3 } }), known(0))],
  ["2026-10-08", parts(NOTHING, NOTHING, NOTHING)],
];

export function contractStackedModel(): ColumnsOverTimeModel {
  return columnsOverTime({
    title: "Tool-call outcomes per day",
    unit: "count",
    periodLabel: "Day",
    valueLabel: "Tool calls",
    coverageNoun: "call",
    series: STACK_SERIES,
    columns: STACKED.map(([key, columnParts]) => ({ period: { key, label: key.slice(5) }, parts: columnParts })),
  });
}

// The bars' fixture: whole rows, a row of zeros, a row with an unknown part
// and one with a partly known part (both partial), and rows with no known
// part (gaps), first and last included and two of them adjacent.
const BAR_ROWS: readonly (readonly [string, StackPart[]])[] = [
  ["lost-first", parts(NOTHING, NOTHING, NOTHING)],
  ["npm", parts(known(5), known(2), known(1))],
  ["git", parts(known(4), NOTHING, known(1))],
  ["idle", parts(known(0), known(0), known(0))],
  ["lost-a", parts(NOTHING, NOTHING, NOTHING)],
  ["lost-b", parts(NOTHING, NOTHING, NOTHING)],
  ["make", parts(known(3), partial(2, { coverage: { known: 2, total: 3 } }), known(0))],
  ["lost-last", parts(NOTHING, NOTHING, NOTHING)],
];

export function contractBarsModel(): BarsModel {
  return bars({
    title: "Shell calls by program",
    unit: "count",
    categoryLabel: "Program",
    coverageNoun: "call",
    series: STACK_SERIES,
    rows: BAR_ROWS.map(([key, rowParts]) => ({ key, label: key, parts: rowParts })),
  });
}

// The lines' fixture: an unknown first and last period, a run of two adjacent
// unknown periods, a lone known period between unknown ones (a dot), a known
// 0 and partial points, so a renderer cannot pass by luck.
const LOST = unknown("No AI Credits recorded for this turn");
const LINE_DATA: readonly Datum[] = [LOST, known(5), partial(2.5, { coverage: { known: 1, total: 2 } }), LOST, LOST, known(3.5), LOST, known(0), known(1.25), partial(4), LOST];

export function contractLinesModel(): LinesModel {
  return lines({
    title: "AI Credits per turn",
    unit: "AI_CREDITS",
    periodLabel: "Turn",
    periods: LINE_DATA.map((_, index) => ({ key: `p${String(index).padStart(2, "0")}`, label: String(index) })),
    series: [{ key: "ai-credits", label: "AI Credits", data: LINE_DATA }],
  });
}

// Bars of one series against a reference line (the replay comparison's
// measured total): whole rows, a partly known row and unknown rows, the line
// inside the data's range so the axis has to span it.
const SIMULATED = [{ key: "total", label: "Simulated total" }] as const;
const total = (datum: Datum): StackPart[] => [{ series: "total", datum }];
const REFERENCE_ROWS: readonly (readonly [string, Datum])[] = [
  ["opus", known(4.79)],
  ["gpt", known(3.36)],
  ["part", partial(1.5, { coverage: { known: 1, total: 2 } })],
  ["grok", unknown("replayed, but not priced")],
  ["lost", unknown("no price for this model")],
];

export function contractReferenceBarsModel(): BarsModel {
  return bars({
    title: "Simulated total per model",
    unit: "USD",
    categoryLabel: "Model",
    series: SIMULATED,
    totalColumn: false,
    rows: REFERENCE_ROWS.map(([key, datum]) => ({ key, label: key, parts: total(datum) })),
    referenceLines: [{ key: "measured", label: "Measured", value: 4.82 }],
  });
}

// The partition's fixture: a known total, whole parts, a part of 0, a run of
// two unknown parts (one marker holds both) and a remainder row, so a
// renderer cannot pass by luck.
export function contractPartitionModel(): PartitionModel {
  return partition({
    title: "System prompt",
    unit: "tokens",
    partLabel: "Component",
    valueLabel: "Tokens",
    total: known(1000),
    parts: [
      { key: "instructions", label: "Instructions", datum: known(600) },
      { key: "tools", label: "Tool definitions", datum: unknown("The log does not name the tool definitions") },
      { key: "empty", label: "Empty", datum: known(0) },
      { key: "skills", label: "Skills", datum: known(150) },
      { key: "mcp", label: "MCP servers", datum: unknown("The log does not count MCP tokens") },
    ],
  });
}

// The waterfall's fixture: a partly known first total, an effect that cannot
// be placed (between two breaks), a run of two unknown effects, an effect
// drawn back from the known last total, and a zero effect.
export function contractWaterfallModel(): WaterfallModel {
  const reason = "No price for 2 turns";
  return waterfall({
    title: "Why cost changed",
    unit: "AI_CREDITS",
    stepLabel: "Step",
    valueLabel: "AI Credits",
    steps: [
      { key: "a", label: "Aug 2026", kind: "total", datum: partial(80, { coverage: { known: 8, total: 10 } }) },
      { key: "usage", label: "Usage", kind: "effect", datum: known(30) },
      { key: "price", label: "Price", kind: "effect", datum: unknown(reason) },
      { key: "mix", label: "Mix", kind: "effect", datum: unknown(reason) },
      { key: "other", label: "Other", kind: "effect", datum: known(-10) },
      { key: "none", label: "None", kind: "effect", datum: known(0) },
      { key: "b", label: "Oct 2026", kind: "total", datum: known(100, { coverage: { known: 10, total: 10 } }) },
    ],
  });
}

// The timeline's fixture: two kinds, events a day apart (so one label is
// dropped) and two on one day (one x), inside a period wider than the events.
export function contractTimelineModel(): TimelineModel {
  const event = (key: string, date: string, kind: string) => ({ key, date, kind, label: `Day ${date.slice(5)}`, description: `Day ${date.slice(5)} (${kind})` });
  return timeline({
    title: "Price changes",
    since: "2026-10-01",
    sinceLabel: "Oct 1",
    until: "2026-12-31",
    untilLabel: "Dec 31",
    events: [event("d1", "2026-10-15", "documented"), event("o1", "2026-10-16", "observed"), event("d2", "2026-11-20", "documented"), event("o2", "2026-11-20", "observed"), event("d3", "2026-12-24", "documented")],
  });
}

// Every step known, as W24 draws today.
export function contractKnownWaterfallModel(): WaterfallModel {
  return waterfall({
    title: "Why cost changed",
    unit: "AI_CREDITS",
    stepLabel: "Step",
    valueLabel: "AI Credits",
    steps: [
      { key: "a", label: "Aug 2026", kind: "total", datum: known(18.24) },
      { key: "usage", label: "Usage", kind: "effect", datum: known(4.13) },
      { key: "price", label: "Price", kind: "effect", datum: known(-1.86) },
      { key: "b", label: "Oct 2026", kind: "total", datum: known(20.51) },
    ],
  });
}
