// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { summarizeRoundUsage } from "./round-usage.js";
import { turnViewSchema } from "./turn-view.js";

const usage = {
  uncachedInput: { known: true, value: 10 },
  cacheWrite: { known: true, value: 0 },
  cacheRead: { known: true, value: 90 },
  tool: { known: false, reason: "n/a" },
  vision: { known: false, reason: "n/a" },
  reasoning: { known: false, reason: "n/a" },
  output: { known: true, value: 5 },
  costAiCredits: { known: false, reason: "n/a" },
  model: "m",
};

const cost = {
  billed: { known: false, reason: "no billed figure" },
  reported: { known: false, reason: "no reported figure" },
  priced: { known: true, amount: 0.25, currency: "USD", basis: "priced", priceVersionIds: ["anthropic-api:m:2026-10-01"] },
};
const preferredCost = cost.priced;

describe("turnViewSchema", () => {
  it("accepts a bounded turn view", () => {
    const view = {
      sessionId: "s1",
      providerId: "claude-code",
      turnIndex: 0,
      turnCount: 1,
      model: "m",
      userMessage: "hello",
      userMessageTruncated: false,
      assistantResponse: "hi…",
      assistantResponseTruncated: true,
      explanation: "",
      usage,
      cost,
      preferredCost,
      toolCalls: [{ name: "Bash", kind: "shell", status: "error", failureCategory: "timeout", exitCode: 124, command: "npm test", durationMs: 10 }],
    };
    expect(turnViewSchema.parse(view)).toEqual(view);
  });

  it("accepts the reasons text and tool calls are unavailable", () => {
    const view = {
      sessionId: "s1",
      turnIndex: 0,
      turnCount: 1,
      model: "m",
      userMessage: "",
      userMessageTruncated: false,
      assistantResponse: "",
      assistantResponseTruncated: false,
      explanation: "",
      usage,
      cost,
      preferredCost,
      toolCalls: [],
      textUnavailableReason: "no text",
      toolCallsUnavailableReason: "no calls",
    };
    expect(turnViewSchema.parse(view)).toEqual(view);
  });
  // Ledger v2 task 6.3: per-round usage, compact as the other MCP figures (null is unknown, never 0).
  describe("roundUsage", () => {
    const base = {
      sessionId: "s1",
      turnIndex: 0,
      turnCount: 1,
      model: "m",
      userMessage: "",
      userMessageTruncated: false,
      assistantResponse: "",
      assistantResponseTruncated: false,
      explanation: "",
      usage,
      cost,
      preferredCost,
      toolCalls: [],
    };
    const figures = { uncachedInput: 10, cacheWrite: null, cacheRead: 90, reasoning: null, output: 5, aiCredits: null, estimated: false };

    it("accepts the rounds' figures, their totals, the usage outside the rounds and the unknown figures' reasons", () => {
      const view = {
        ...base,
        roundUsage: {
          rounds: [{ index: 0, model: "m", ...figures }],
          totalRounds: 1,
          truncated: false,
          totals: summarizeRoundUsage([]),
          outsideRounds: { records: 1, reason: "a helper agent's request", model: "m", ...figures, reportedCostUsd: 0.5 },
          unavailableReasons: ["not recorded"],
        },
      };
      expect(turnViewSchema.parse(view)).toEqual(view);
    });

    it("accepts the reason per-round usage is unknown", () => {
      const view = { ...base, roundUsageUnavailableReason: "the event log is missing" };
      expect(turnViewSchema.parse(view)).toEqual(view);
    });

    it("rejects a negative round figure", () => {
      const view = { ...base, roundUsage: { rounds: [{ index: 0, model: "m", ...figures, output: -1 }], totalRounds: 1, truncated: false, totals: summarizeRoundUsage([]), unavailableReasons: [] } };
      expect(() => turnViewSchema.parse(view)).toThrow();
    });
  });
});
