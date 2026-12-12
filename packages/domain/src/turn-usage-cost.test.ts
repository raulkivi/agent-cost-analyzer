// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { CostFigure } from "./cost-figure.js";
import type { TurnUsage } from "./turn-usage.js";
import { billedFigure, reportedFigure, usageCostFigures } from "./turn-usage-cost.js";

// A turn's billed, reported and priced figures as the session carries them:
// AI Credits from the log, the agent's own cost, and the priced cost the API
// puts on providers without AI Credits. Unknown is never 0.

const unknown = { known: false as const, reason: "not recorded" };

function usage(overrides: Partial<TurnUsage> = {}): TurnUsage {
  return {
    uncachedInput: unknown,
    cacheWrite: unknown,
    cacheRead: unknown,
    tool: unknown,
    vision: unknown,
    reasoning: unknown,
    output: unknown,
    costAiCredits: unknown,
    model: "m",
    ...overrides,
  };
}

const PRICED: CostFigure = { known: true, amount: 0.42, currency: "USD", basis: "priced", priceVersionIds: ["v1"] };

describe("billedFigure", () => {
  it("is the turn's AI Credits, billed", () => {
    expect(billedFigure(usage({ costAiCredits: { known: true, value: 2.5 } }))).toEqual({ known: true, amount: 2.5, currency: "AI_CREDITS", basis: "billed" });
  });

  it("keeps an estimate's mark", () => {
    expect(billedFigure(usage({ costAiCredits: { known: true, value: 2.5, estimated: true } }))).toMatchObject({ estimated: true });
  });

  it("is unknown with the count's reason", () => {
    expect(billedFigure(usage())).toEqual({ known: false, reason: "not recorded" });
  });
});

describe("reportedFigure", () => {
  it("is the agent's own cost in USD", () => {
    expect(reportedFigure(usage({ reportedCostUsd: { known: true, value: 0.4 } }))).toEqual({ known: true, amount: 0.4, currency: "USD", basis: "reported" });
  });

  it("is unknown when the provider logs no cost", () => {
    expect(reportedFigure(usage())).toEqual({ known: false, reason: "This provider logs no cost of its own." });
  });

  it("is unknown with the count's reason", () => {
    expect(reportedFigure(usage({ reportedCostUsd: { known: false, reason: "no cost line" } }))).toEqual({ known: false, reason: "no cost line" });
  });
});

describe("usageCostFigures", () => {
  it("reads all three bases from the usage", () => {
    expect(
      usageCostFigures(usage({ costAiCredits: { known: true, value: 3 }, reportedCostUsd: { known: true, value: 0.1 }, pricedCost: PRICED })),
    ).toEqual({
      billed: { known: true, amount: 3, currency: "AI_CREDITS", basis: "billed" },
      reported: { known: true, amount: 0.1, currency: "USD", basis: "reported" },
      priced: PRICED,
    });
  });

  it("has no priced figure where the API put none, never 0", () => {
    expect(usageCostFigures(usage()).priced).toEqual({ known: false, reason: "No priced cost was recorded." });
  });
});
