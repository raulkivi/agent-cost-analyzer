// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { VarianceCurrency } from "@agent-cost-analyzer/domain";
import { describe, expect, it } from "vitest";
import { projectWaterfallModel, waterfallModelFromSteps } from "./waterfall-model.js";

// W24 as a chart-core model: the totals and effects from the variance
// figures, in the shown unit; the core places the levels.
const usd: VarianceCurrency = { currency: "USD", costA: 182.4, costB: 211.2, change: 28.8, usage: 41.3, price: -18.6, mix: 6.1, turnsA: 10, turnsB: 12, byTokenType: [], models: [] };
const labels = { a: "Aug 2026", b: "Oct 2026" };

describe("projectWaterfallModel", () => {
  it("walks from A's cost through usage, price and mix to B's, every figure known, in the shown unit", () => {
    const model = projectWaterfallModel(usd, "AI_CREDITS", labels, "Why cost changed: Aug 2026 to Oct 2026");
    expect(model.title).toBe("Why cost changed: Aug 2026 to Oct 2026");
    expect(model.caption).toBe("Why cost changed: Aug 2026 to Oct 2026. Effects add up to the change exactly");
    expect(model.valueLabel).toBe("AI Credits");
    expect(model.steps.map((step) => [step.key, step.label, step.kind, step.datum.kind])).toEqual([
      ["a", "Aug 2026", "total", "known"],
      ["usage", "Usage", "effect", "known"],
      ["price", "Price", "effect", "known"],
      ["mix", "Mix", "effect", "known"],
      ["b", "Oct 2026", "total", "known"],
    ]);
    const values = model.steps.map((step) => (step.datum.kind === "unknown" ? null : step.datum.value));
    [18240, 4130, -1860, 610, 21120].forEach((want, index) => expect(values[index]).toBeCloseTo(want, 6));
  });

  it("passes an effect that the unit's rounding shows as 0 as 0, so it reads as no change", () => {
    const step = projectWaterfallModel({ ...usd, mix: 1e-15 }, "AI_CREDITS", labels, "W").steps[3]!;
    expect(step.datum).toMatchObject({ kind: "known", value: 0 });
  });
});

describe("waterfallModelFromSteps", () => {
  it("takes the steps' figures and kinds; a no-change step is 0", () => {
    const model = waterfallModelFromSteps(
      "Why",
      [
        { key: "a", label: "A", kind: "total", value: 10, from: 0, to: 10 },
        { key: "usage", label: "Usage", kind: "none", value: 0.001, from: 10, to: 10.001 },
        { key: "price", label: "Price", kind: "decrease", value: -2, from: 10.001, to: 8.001 },
        { key: "b", label: "B", kind: "total", value: 8, from: 0, to: 8 },
      ],
      "USD",
    );
    expect(model.steps.map((step) => [step.kind, step.datum.kind === "unknown" ? null : step.datum.value])).toEqual([
      ["total", 10],
      ["effect", 0],
      ["effect", -2],
      ["total", 8],
    ]);
    expect(model.caption).toBe("Why. Effects add up to the change exactly");
  });
});
