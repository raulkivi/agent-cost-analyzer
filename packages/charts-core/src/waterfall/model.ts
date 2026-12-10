// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ValueFormatter } from "../table/chart-table.js";
import type { ChartUnit, Datum } from "../value/datum.js";
import { summarize, type ChartSummary } from "../value/summary.js";
import { UNKNOWN_TEXT } from "../value/words.js";

// The waterfall (docs/plans/ledger-v2/charts-core.md §3.5): a total, the
// effects that move it, and the total they arrive at. Today's W24 explains
// a month-on-month cost change as usage, price and mix effects.

export interface WaterfallStepInput {
  readonly key: string;
  // The step's axis label and table row header.
  readonly label: string;
  // A total stands on the baseline; an effect floats between two levels.
  readonly kind: "total" | "effect";
  // A total is 0 or more; an effect may be negative. An effect is known or
  // unknown: a partly known effect has no level to end at.
  readonly datum: Datum;
}

export interface WaterfallInput {
  // Names the chart.
  readonly title: string;
  // Captions the table; default the title.
  readonly caption?: string;
  readonly unit: ChartUnit;
  // Heads the table's first column ("Step").
  readonly stepLabel: string;
  // Heads the value column ("AI Credits").
  readonly valueLabel: string;
  // What coverage counts; "turn" by default.
  readonly coverageNoun?: string;
  // The first and the last are totals.
  readonly steps: readonly WaterfallStepInput[];
}

export interface WaterfallModel {
  readonly kind: "waterfall";
  readonly title: string;
  readonly caption: string;
  readonly unit: ChartUnit;
  readonly stepLabel: string;
  readonly valueLabel: string;
  readonly coverageNoun: string;
  readonly steps: readonly WaterfallStepInput[];
}

// More steps than a waterfall can show side by side.
export const MAX_STEPS = 100;

function checkText(value: string, what: string): void {
  if (value.trim() === "") throw new RangeError(`${what} cannot be empty`);
}

export function waterfall(input: WaterfallInput): WaterfallModel {
  checkText(input.title, "title");
  if (input.caption !== undefined) checkText(input.caption, "caption");
  checkText(input.stepLabel, "stepLabel");
  checkText(input.valueLabel, "valueLabel");
  const coverageNoun = input.coverageNoun ?? "turn";
  checkText(coverageNoun, "coverageNoun");
  const { steps } = input;
  if (steps.length < 2 || steps.length > MAX_STEPS) throw new RangeError(`from 2 to ${MAX_STEPS} steps, got ${steps.length}`);
  if (steps[0]!.kind !== "total" || steps[steps.length - 1]!.kind !== "total") throw new RangeError("the first and the last step are totals");
  const seen = new Set<string>();
  for (const step of steps) {
    if (seen.has(step.key)) throw new RangeError(`step key ${step.key} repeats`);
    seen.add(step.key);
    if (step.kind === "effect" && step.datum.kind === "partial") throw new RangeError(`effect ${step.key} is partly known; an effect is known or unknown`);
    if (step.kind === "total" && step.datum.kind !== "unknown" && step.datum.value < 0) throw new RangeError(`total ${step.key} is negative`);
  }
  return { kind: "waterfall", title: input.title, caption: input.caption ?? input.title, unit: input.unit, stepLabel: input.stepLabel, valueLabel: input.valueLabel, coverageNoun, steps };
}

const MINUS = "−";

// How a step's figure reads, in the chart and in its table: a total as the
// formatter writes it; an effect with a written sign, never color alone. An
// effect of 0 has no sign: the caller passes 0 for what its rounding shows as 0.
export function waterfallValueText(step: WaterfallStepInput, format: ValueFormatter): string {
  const { datum } = step;
  if (datum.kind === "unknown") return UNKNOWN_TEXT;
  if (step.kind === "total") return format(datum.value);
  const text = format(Math.abs(datum.value));
  if (datum.value > 0) return `+${text}`;
  if (datum.value < 0) return `${MINUS}${text}`;
  return text;
}

export type WaterfallSummary = ChartSummary;

export function waterfallSummary(model: WaterfallModel): WaterfallSummary {
  return summarize(model.steps.map(({ key, label, datum }) => ({ key, label, datum })));
}
