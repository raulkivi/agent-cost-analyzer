// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { RoundUsage } from "@agent-cost-analyzer/domain";
import { PER_ROUND_USAGE_UNKNOWN, roundUsageView } from "./round-usage-view.js";

const known = (value: number) => ({ known: true as const, value });
const unknown = (reason: string) => ({ known: false as const, reason });

function usage(overrides: Partial<RoundUsage> = {}): RoundUsage {
  return {
    model: "gpt-x",
    uncachedInput: known(1200),
    cacheWrite: known(0),
    cacheRead: known(48_000),
    tool: known(0),
    vision: known(0),
    reasoning: known(310),
    output: known(950),
    costAiCredits: known(0.4213),
    ...overrides,
  };
}

describe("roundUsageView", () => {
  it("formats known token counts and AI Credits with the shared formatters", () => {
    const view = roundUsageView(usage());
    expect(view.kind).toBe("figures");
    if (view.kind !== "figures") return;
    expect(view.figures.map((figure) => [figure.label, figure.text])).toEqual([
      ["Uncached input", "1.2k"],
      ["Cache write", "0"],
      ["Cache read", "48k"],
      ["Reasoning", "310"],
      ["Output", "950"],
      ["AI Credits", "0.42"],
    ]);
    expect(view.figures.every((figure) => !figure.unknown)).toBe(true);
  });

  it("shows an unknown figure as unknown with its reason, never 0", () => {
    const view = roundUsageView(usage({ costAiCredits: unknown("The log keeps AI Credits per turn only.") }));
    if (view.kind !== "figures") throw new Error("expected figures");
    const credits = view.figures.find((figure) => figure.label === "AI Credits");
    expect(credits).toEqual({
      label: "AI Credits",
      text: "unknown",
      unknown: true,
      reason: "The log keeps AI Credits per turn only.",
    });
    expect(view.figures.filter((figure) => figure.unknown)).toHaveLength(1);
  });

  it("marks a local-tokenizer estimate", () => {
    const view = roundUsageView(usage({ output: { known: true, value: 950, estimated: true } }));
    if (view.kind !== "figures") throw new Error("expected figures");
    expect(view.figures.find((figure) => figure.label === "Output")?.text).toBe("950 (estimated)");
  });

  it("says per-round usage is unknown when the source gives a round no usage", () => {
    expect(roundUsageView(undefined)).toEqual({ kind: "unavailable", text: PER_ROUND_USAGE_UNKNOWN });
    expect(PER_ROUND_USAGE_UNKNOWN).toBe("per-round usage unknown");
  });

  it("is the same for a turn with one round", () => {
    expect(roundUsageView(usage())).toEqual(roundUsageView(usage()));
  });
});
