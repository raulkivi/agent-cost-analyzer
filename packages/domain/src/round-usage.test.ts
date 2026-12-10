// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  addRoundUsages,
  roundUsageOfRequest,
  roundUsageSchema,
  roundUsageTotalsSchema,
  summarizeRoundUsage,
  usageOutsideRoundsSchema,
  type RoundUsage,
} from "./round-usage.js";
import type { TokenCount } from "./token-count.js";

const known = (value: number): TokenCount => ({ known: true, value });
const unknown = (reason: string): TokenCount => ({ known: false, reason });

function round(overrides: Partial<RoundUsage> = {}): RoundUsage {
  return {
    uncachedInput: known(100),
    cacheWrite: known(20),
    cacheRead: known(300),
    tool: unknown("no tool split"),
    vision: unknown("no vision split"),
    reasoning: known(5),
    output: known(40),
    costAiCredits: unknown("no AI Credits"),
    model: "model-a",
    ...overrides,
  };
}

describe("roundUsageSchema", () => {
  it("accepts a turn's own figures plus an optional reported cost", () => {
    const usage = round({ reportedCostUsd: known(0.01), extendedCacheWrite: known(0) });

    expect(roundUsageSchema.parse(usage)).toEqual(usage);
  });

  it("rejects a round without a model", () => {
    const withoutModel: Partial<RoundUsage> = round();
    delete withoutModel.model;

    expect(() => roundUsageSchema.parse(withoutModel)).toThrow();
  });
});

describe("usageOutsideRoundsSchema", () => {
  it("needs at least one record and a reason", () => {
    expect(() => usageOutsideRoundsSchema.parse({ records: 0, reason: "x", usage: round() })).toThrow();
    expect(() => usageOutsideRoundsSchema.parse({ records: 1, reason: "", usage: round() })).toThrow();
    expect(usageOutsideRoundsSchema.parse({ records: 2, reason: "helper requests", usage: round() }).records).toBe(2);
  });
});

describe("summarizeRoundUsage", () => {
  it("sums each figure over the rounds and counts every round as known", () => {
    const totals = summarizeRoundUsage([round(), round({ output: known(60) })]);

    expect(totals.output).toEqual({ value: 100, knownRounds: 2, rounds: 2 });
    expect(totals.cacheRead).toEqual({ value: 600, knownRounds: 2, rounds: 2 });
  });

  it("sums only the known rounds and says how many are known", () => {
    const totals = summarizeRoundUsage([round(), round({ cacheWrite: unknown("not recorded") }), round()]);

    expect(totals.cacheWrite).toEqual({ value: 40, knownRounds: 2, rounds: 3 });
  });

  it("is null, never 0, when no round knows the figure", () => {
    const totals = summarizeRoundUsage([round(), round()]);

    expect(totals.costAiCredits).toEqual({ value: null, knownRounds: 0, rounds: 2 });
    expect(totals.tool.value).toBeNull();
  });

  it("counts a round without usage as unknown for every figure", () => {
    const totals = summarizeRoundUsage([round(), undefined]);

    expect(totals.output).toEqual({ value: 40, knownRounds: 1, rounds: 2 });
  });

  it("keeps the estimate mark of a local-tokenizer figure", () => {
    const totals = summarizeRoundUsage([round({ output: { known: true, value: 7, estimated: true } }), round()]);

    expect(totals.output).toEqual({ value: 47, knownRounds: 2, rounds: 2, estimated: true });
  });

  it("lists the optional figures only when a round records them", () => {
    expect(summarizeRoundUsage([round(), round()]).reportedCostUsd).toBeUndefined();

    const totals = summarizeRoundUsage([round({ reportedCostUsd: known(0.5) }), round()]);

    expect(totals.reportedCostUsd).toEqual({ value: 0.5, knownRounds: 1, rounds: 2 });
  });

  it("gives every figure no rounds for a turn without a model request", () => {
    expect(summarizeRoundUsage([]).output).toEqual({ value: null, knownRounds: 0, rounds: 0 });
  });

  it("is schema-valid and never sums the known rounds past the all-known total (property)", () => {
    const figure = fc.oneof(
      fc.integer({ min: 0, max: 1_000_000 }).map(known),
      fc.constant(unknown("not recorded")),
    );
    fc.assert(
      fc.property(fc.array(figure, { maxLength: 30 }), (outputs) => {
        const totals = summarizeRoundUsage(outputs.map((output) => round({ output })));
        roundUsageTotalsSchema.parse(totals);
        const all = outputs.reduce((sum, output) => sum + (output.known ? output.value : 0), 0);
        expect(totals.output.knownRounds).toBe(outputs.filter((output) => output.known).length);
        expect(totals.output.value ?? 0).toBe(all);
        expect(totals.output.rounds).toBe(outputs.length);
      }),
    );
  });
});

describe("roundUsageTotalsSchema", () => {
  it("rejects a total with more known rounds than rounds, or a value without a known round", () => {
    const valid = summarizeRoundUsage([round()]);

    expect(() => roundUsageTotalsSchema.parse({ ...valid, output: { value: 1, knownRounds: 2, rounds: 1 } })).toThrow();
    expect(() => roundUsageTotalsSchema.parse({ ...valid, output: { value: 1, knownRounds: 0, rounds: 1 } })).toThrow();
    expect(() => roundUsageTotalsSchema.parse({ ...valid, output: { value: null, knownRounds: 1, rounds: 1 } })).toThrow();
  });
});

describe("addRoundUsages", () => {
  it("sums each figure and takes the latest model", () => {
    const sum = addRoundUsages([round(), round({ model: "model-b", output: known(2) })]);

    expect(sum.output).toEqual(known(42));
    expect(sum.model).toBe("model-b");
  });

  it("makes a figure unknown, with the first reason, when one part is unknown", () => {
    const sum = addRoundUsages([round(), round({ cacheWrite: unknown("first") }), round({ cacheWrite: unknown("second") })]);

    expect(sum.cacheWrite).toEqual(unknown("first"));
  });

  it("keeps the estimate mark", () => {
    expect(addRoundUsages([round({ output: { known: true, value: 1, estimated: true } }), round()]).output).toEqual({
      known: true,
      value: 41,
      estimated: true,
    });
  });

  it("keeps an optional figure only when every part records it", () => {
    expect(addRoundUsages([round(), round()]).reportedCostUsd).toBeUndefined();
    expect(addRoundUsages([round({ reportedCostUsd: known(1) }), round({ reportedCostUsd: known(2) })]).reportedCostUsd).toEqual(known(3));
    expect(addRoundUsages([round({ reportedCostUsd: known(1) }), round()]).reportedCostUsd?.known).toBe(false);
  });

  it("refuses an empty list", () => {
    expect(() => addRoundUsages([])).toThrow();
  });
});

describe("roundUsageOfRequest", () => {
  it("keeps a one-request turn's figures and drops the turn-only fields", () => {
    const usage = roundUsageOfRequest({
      ...round({ extendedCacheWrite: known(3), reportedCostUsd: known(0.2) }),
      roundsCount: 1,
      pricedCost: { known: false, reason: "not priced" },
    });

    expect(usage).toEqual(round({ extendedCacheWrite: known(3), reportedCostUsd: known(0.2) }));
    expect(roundUsageSchema.parse(usage)).toEqual(usage);
  });
});
