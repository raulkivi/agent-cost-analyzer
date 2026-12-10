// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { known, waterfall, type WaterfallModel, type WaterfallStepInput } from "@agent-cost-analyzer/charts-core";
import type { VarianceCurrency } from "@agent-cost-analyzer/domain";
import { unitLabel, usdIn, type DisplayUnit } from "./cost-format.js";
import { showsAsNoChange, type WaterfallStep } from "./project-model.js";

// The "why cost changed" waterfall (W24) as a chart-core model. The chart is
// built from priced turns only, so every figure is known; the turns without
// a price are listed in a note under the chart, not in it.

const caption = (title: string) => `${title}. Effects add up to the change exactly`;

const model = (title: string, unit: DisplayUnit, steps: WaterfallStepInput[]): WaterfallModel =>
  waterfall({ title, caption: caption(title), unit, stepLabel: "Step", valueLabel: unitLabel(unit), steps });

export function projectWaterfallModel(row: VarianceCurrency, unit: DisplayUnit, labels: { a: string; b: string }, title: string): WaterfallModel {
  const shown = (usd: number) => usdIn(usd, unit)!;
  // What the unit's rounding shows as 0 is no change: no sign, no color.
  const effect = (key: string, label: string, usd: number): WaterfallStepInput => {
    const value = shown(usd);
    return { key, label, kind: "effect", datum: known(showsAsNoChange(value, unit) ? 0 : value) };
  };
  return model(title, unit, [
    { key: "a", label: labels.a, kind: "total", datum: known(shown(row.costA)) },
    effect("usage", "Usage", row.usage),
    effect("price", "Price", row.price),
    effect("mix", "Mix", row.mix),
    { key: "b", label: labels.b, kind: "total", datum: known(shown(row.costB)) },
  ]);
}

// Steps already in the shown unit (the chat view's cost change result): their
// figures and kinds, never their levels, which the core places.
export function waterfallModelFromSteps(title: string, steps: readonly WaterfallStep[], unit: DisplayUnit): WaterfallModel {
  return model(
    title,
    unit,
    steps.map((step) => ({ key: step.key, label: step.label, kind: step.kind === "total" ? "total" : "effect", datum: known(step.kind === "none" ? 0 : step.value) })),
  );
}
