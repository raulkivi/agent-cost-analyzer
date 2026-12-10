// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { CurrencyBlock } from "../../view-models/index.js";
import { costChangeModel } from "./cost-change-model.js";

// The chat view's waterfall model, built at the caller from the view model's
// steps (charts-core.md §3.5): figures and kinds only, never levels.

const steps = (usage: number, price: number, mix: number): CurrencyBlock["steps"] => [
  { kind: "start", label: "2026-09", value: 100, text: "100.00" },
  { kind: "usage", label: "Usage", value: usage, text: "" },
  { kind: "price", label: "Price", value: price, text: "" },
  { kind: "mix", label: "Mix", value: mix, text: "" },
  { kind: "end", label: "2026-10", value: 100 + usage + price + mix, text: "" },
];

const block = (currency: CurrencyBlock["currency"], list: CurrencyBlock["steps"]) => ({ currency, steps: list }) as unknown as CurrencyBlock;

describe("costChangeModel", () => {
  it("makes a total of the first and last step and an effect of the three between", () => {
    const model = costChangeModel(block("AI_CREDITS", steps(50, -20, 10)), "Waterfall from 2026-09 to 2026-10, AI Credits");
    expect(model.title).toBe("Waterfall from 2026-09 to 2026-10, AI Credits");
    expect(model.valueLabel).toBe("AI Credits");
    expect(model.unit).toBe("AI_CREDITS");
    expect(model.steps.map((step) => [step.key, step.kind, step.label])).toEqual([
      ["a", "total", "2026-09"],
      ["usage", "effect", "Usage"],
      ["price", "effect", "Price"],
      ["mix", "effect", "Mix"],
      ["b", "total", "2026-10"],
    ]);
    expect(model.steps.map((step) => (step.datum.kind === "known" ? step.datum.value : null))).toEqual([100, 50, -20, 10, 140]);
  });

  it("names USD for a USD block", () => {
    const model = costChangeModel(block("USD", steps(1, 0, 0)), "t");
    expect(model.valueLabel).toBe("USD");
    expect(model.unit).toBe("USD");
  });

  it("passes 0 for an effect that AI Credits' rounding shows as 0, so it has no sign", () => {
    const model = costChangeModel(block("AI_CREDITS", steps(0.004, -0.004, 0.006)), "t");
    expect(model.steps.slice(1, 4).map((step) => (step.datum.kind === "known" ? step.datum.value : null))).toEqual([0, 0, 0.006]);
  });

  it("passes 0 for a USD effect below 1e-9, and keeps a small one above it", () => {
    const model = costChangeModel(block("USD", steps(1e-10, -1e-8, 0)), "t");
    expect(model.steps.slice(1, 4).map((step) => (step.datum.kind === "known" ? step.datum.value : null))).toEqual([0, -1e-8, 0]);
  });
});
