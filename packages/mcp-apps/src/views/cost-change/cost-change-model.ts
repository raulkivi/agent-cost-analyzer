// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { known, waterfall, type WaterfallModel, type WaterfallStepInput } from "@agent-cost-analyzer/charts-core";
import { unitLabel } from "@agent-cost-analyzer/ui-kit/lib/cost/cost-format";
import type { CurrencyBlock } from "../../view-models/index.js";

// The chat view's cost change as a chart-core waterfall (charts-core.md
// §3.5), built from the view model's steps: their figures and kinds, never
// their levels, which the core places. The result is priced turns only, so
// every figure is known; the turns without a price are listed in a note.

const SHORT_LABEL = { usage: "Usage", price: "Price", mix: "Mix" } as const;

// What the unit's rounding shows as 0 is no change: no sign, no color.
const showsAsNoChange = (value: number, currency: CurrencyBlock["currency"]): boolean => (currency === "AI_CREDITS" ? Math.round(value * 100) / 100 === 0 : Math.abs(value) < 1e-9);

export function costChangeModel(block: CurrencyBlock, title: string): WaterfallModel {
  const steps: WaterfallStepInput[] = block.steps.map((step) => {
    if (step.kind === "start" || step.kind === "end") return { key: step.kind === "start" ? "a" : "b", label: step.label, kind: "total", datum: known(step.value) };
    return { key: step.kind, label: SHORT_LABEL[step.kind], kind: "effect", datum: known(showsAsNoChange(step.value, block.currency) ? 0 : step.value) };
  });
  return waterfall({ title, unit: block.currency, stepLabel: "Step", valueLabel: unitLabel(block.currency), steps });
}
