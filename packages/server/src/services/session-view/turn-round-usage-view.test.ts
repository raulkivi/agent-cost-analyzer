// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { turnViewRoundUsageSchema, type RoundUsage, type TokenCount, type TurnInspectorDetail } from "@agent-cost-analyzer/domain";
import { buildTurnRoundUsageView, MAX_TURN_VIEW_ROUNDS } from "./turn-round-usage-view.js";

const known = (value: number): TokenCount => ({ known: true, value });
const unknown = (reason: string): TokenCount => ({ known: false, reason });

function usage(overrides: Partial<RoundUsage> = {}): RoundUsage {
  return {
    uncachedInput: known(10),
    cacheWrite: unknown("no cache writes logged"),
    cacheRead: known(90),
    tool: unknown("no tool split"),
    vision: unknown("no vision split"),
    reasoning: known(0),
    output: known(5),
    costAiCredits: known(0.5),
    model: "m",
    ...overrides,
  };
}

function detailOf(usages: (RoundUsage | undefined)[], extra: Partial<TurnInspectorDetail> = {}): TurnInspectorDetail {
  return {
    turnIndex: 0,
    userMessage: [],
    rounds: usages.map((roundUsage, index) => ({
      request: { index, addedMessages: [], toolCalls: [] },
      response: { index, response: [] },
      ...(roundUsage ? { usage: roundUsage } : {}),
    })),
    ...extra,
  };
}

describe("buildTurnRoundUsageView", () => {
  it("gives each round's figures as numbers, null when unknown, with the unknown figures' reasons once", () => {
    const view = buildTurnRoundUsageView(detailOf([usage(), usage({ output: unknown("no output logged") })]));

    expect(view.rounds[0]).toEqual({ index: 0, model: "m", uncachedInput: 10, cacheWrite: null, cacheRead: 90, reasoning: 0, output: 5, aiCredits: 0.5, estimated: false });
    expect(view.rounds[1]!.output).toBeNull();
    expect(view.unavailableReasons).toEqual(["no cache writes logged", "no output logged"]);
    expect(view.totals.output).toEqual({ value: 5, knownRounds: 1, rounds: 2 });
    expect(() => turnViewRoundUsageSchema.parse(view)).not.toThrow();
  });

  it("marks a round with a local-tokenizer estimate and keeps pi's reported cost", () => {
    const view = buildTurnRoundUsageView(detailOf([usage({ output: { known: true, value: 3, estimated: true }, reportedCostUsd: known(0.01) })]));

    expect(view.rounds[0]).toMatchObject({ estimated: true, reportedCostUsd: 0.01 });
  });

  it("gives the usage outside the rounds with its reason", () => {
    const view = buildTurnRoundUsageView(detailOf([usage()], { usageOutsideRounds: { records: 2, reason: "helper requests", usage: usage({ output: known(7) }) } }));

    expect(view.outsideRounds).toMatchObject({ records: 2, reason: "helper requests", output: 7, model: "m" });
  });

  it("keeps the first rounds of a long turn and totals all of them", () => {
    const view = buildTurnRoundUsageView(detailOf(Array.from({ length: MAX_TURN_VIEW_ROUNDS + 5 }, () => usage())));

    expect(view.rounds).toHaveLength(MAX_TURN_VIEW_ROUNDS);
    expect(view).toMatchObject({ totalRounds: MAX_TURN_VIEW_ROUNDS + 5, truncated: true });
    expect(view.totals.output.value).toBe(5 * (MAX_TURN_VIEW_ROUNDS + 5));
  });

  it("makes every figure of a round without usage null", () => {
    const view = buildTurnRoundUsageView(detailOf([undefined]));

    expect(view.rounds[0]).toMatchObject({ output: null, aiCredits: null, model: "unknown" });
    expect(view.unavailableReasons.length).toBeGreaterThan(0);
  });
});
