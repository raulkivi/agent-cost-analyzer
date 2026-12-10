// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { summarizeRoundUsage, type RoundUsage } from "./round-usage.js";
import { turnInspectorDetailSchema } from "./turn-inspector.js";

describe("turnInspectorDetailSchema", () => {
  it("accepts a multi-round turn detail with a text part and a placeholder part", () => {
    const sample = {
      turnIndex: 3,
      userMessage: [{ kind: "text", text: "Fix the flaky test." }],
      rounds: [
        {
          request: {
            index: 0,
            addedMessages: [{ kind: "text", text: "system: you are an agent" }],
            toolCalls: [
              {
                name: "read_file",
                args: [{ kind: "text", text: "src/foo.ts" }],
                result: [{ placeholder: true, kind: "file", path: "src/foo.ts", sizeBytes: 40000 }],
              },
            ],
          },
          response: {
            index: 0,
            response: [{ kind: "text", text: "I read the file." }],
            reasoning: [{ kind: "text", text: "Let me check the file first." }],
          },
        },
      ],
    };

    expect(turnInspectorDetailSchema.parse(sample)).toEqual(sample);
  });

  it("accepts a turn with zero rounds (no model request made)", () => {
    const sample = {
      turnIndex: 0,
      userMessage: [{ kind: "text", text: "hi" }],
      rounds: [],
    };

    expect(turnInspectorDetailSchema.parse(sample)).toEqual(sample);
  });

  it("accepts a response round with no reasoning field", () => {
    const sample = {
      turnIndex: 0,
      userMessage: [],
      rounds: [
        {
          request: { index: 0, addedMessages: [], toolCalls: [] },
          response: { index: 0, response: [{ kind: "text", text: "ok" }] },
        },
      ],
    };

    expect(turnInspectorDetailSchema.parse(sample)).toEqual(sample);
  });

  it("accepts an image placeholder with no path or sizeBytes", () => {
    const sample = {
      turnIndex: 0,
      userMessage: [{ placeholder: true, kind: "image" }],
      rounds: [],
    };

    expect(turnInspectorDetailSchema.parse(sample)).toEqual(sample);
  });

  it("accepts a reason the turn's rounds are unknown, so an empty list isn't read as no requests", () => {
    const sample = { turnIndex: 2, userMessage: [], rounds: [], unavailableReason: "the event log is missing" };

    expect(turnInspectorDetailSchema.parse(sample)).toEqual(sample);
  });

  // pi's context_edit: a later entry left a response or tool result out of
  // (or replaced it in) the model's context; usage still counts.
  it("accepts a context edit on a response round and on a tool call", () => {
    const edit = { kind: "omitted", note: "left out of later context" };
    const sample = {
      turnIndex: 0,
      userMessage: [],
      rounds: [
        {
          request: {
            index: 0,
            addedMessages: [],
            toolCalls: [{ name: "read", args: [], result: [], contextEdit: edit }],
          },
          response: { index: 0, response: [], contextEdit: { kind: "replaced", note: "replaced" } },
        },
      ],
    };

    expect(turnInspectorDetailSchema.parse(sample)).toEqual(sample);
  });

  it("rejects an unknown context edit kind", () => {
    const sample = {
      turnIndex: 0,
      userMessage: [],
      rounds: [{ request: { index: 0, addedMessages: [], toolCalls: [] }, response: { index: 0, response: [], contextEdit: { kind: "hidden", note: "x" } } }],
    };

    expect(() => turnInspectorDetailSchema.parse(sample)).toThrow();
  });

  it("rejects an unknown content-part kind", () => {
    const sample = {
      turnIndex: 0,
      userMessage: [{ kind: "audio", text: "nope" }],
      rounds: [],
    };

    expect(() => turnInspectorDetailSchema.parse(sample)).toThrow();
  });
  // Ledger v2 task 6.3: per-round usage, additive and optional.
  describe("per-round usage", () => {
    const usage: RoundUsage = {
      uncachedInput: { known: true, value: 10 },
      cacheWrite: { known: false, reason: "not recorded" },
      cacheRead: { known: true, value: 90 },
      tool: { known: false, reason: "no split" },
      vision: { known: false, reason: "no split" },
      reasoning: { known: true, value: 0 },
      output: { known: true, value: 5 },
      costAiCredits: { known: true, value: 0.25 },
      model: "model-a",
    };
    const roundWithUsage = {
      request: { index: 0, addedMessages: [], toolCalls: [] },
      response: { index: 0, response: [] },
      usage,
    };

    it("accepts a round's usage, the usage outside the rounds and the rounds' totals", () => {
      const sample = {
        turnIndex: 1,
        userMessage: [],
        rounds: [roundWithUsage],
        usageOutsideRounds: { records: 1, reason: "a helper agent's request", usage },
        roundUsageTotals: summarizeRoundUsage([usage]),
      };

      expect(turnInspectorDetailSchema.parse(sample)).toEqual(sample);
    });

    it("rejects a round whose usage has a malformed figure", () => {
      const sample = {
        turnIndex: 0,
        userMessage: [],
        rounds: [{ ...roundWithUsage, usage: { ...usage, output: { known: true } } }],
      };

      expect(() => turnInspectorDetailSchema.parse(sample)).toThrow();
    });
  });
});
