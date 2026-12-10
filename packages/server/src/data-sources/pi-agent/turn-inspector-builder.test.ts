// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { latestContextEdits } from "./context-edits.js";
import type { PiRawEntry } from "./pi-jsonl-reader.js";
import type { PiTurnGroup } from "./turn-grouper.js";
import { buildTurnInspectorDetail } from "./turn-inspector-builder.js";
import { extractTurnUsage } from "./usage-extractor.js";

function userMessage(id: string, content: unknown = "hello"): PiRawEntry {
  return { type: "message", id, message: { role: "user", content } };
}
function assistantMessage(id: string, content: unknown[]): PiRawEntry {
  return { type: "message", id, message: { role: "assistant", model: "claude-x", content } };
}
function toolResultMessage(id: string, toolCallId: string, toolName: string, content: unknown = "ok"): PiRawEntry {
  return { type: "message", id, message: { role: "toolResult", toolCallId, toolName, content, isError: false } };
}

function group(entries: PiRawEntry[]): PiTurnGroup {
  return { userMessageEntry: entries[0], precedingEntries: [], entries };
}

describe("buildTurnInspectorDetail", () => {
  it("returns one round per assistant message, with the user message as round 0's added content", () => {
    const g = group([
      userMessage("u1", "please read the file"),
      assistantMessage("a1", [{ type: "text", text: "sure, reading it" }]),
    ]);

    const detail = buildTurnInspectorDetail(0, g);

    expect(detail.turnIndex).toBe(0);
    expect(detail.rounds).toHaveLength(1);
    expect(detail.rounds[0].request.addedMessages).toEqual([{ kind: "text", text: "please read the file" }]);
    expect(detail.rounds[0].response.response).toEqual([{ kind: "text", text: "sure, reading it" }]);
  });

  it("a turn with no assistant messages returns rounds: []", () => {
    const detail = buildTurnInspectorDetail(2, group([userMessage("u1")]));

    expect(detail).toEqual({ turnIndex: 2, userMessage: [], rounds: [] });
  });

  it("separates thinking blocks into the response's reasoning field", () => {
    const g = group([
      userMessage("u1"),
      assistantMessage("a1", [
        { type: "thinking", text: "let me think" },
        { type: "text", text: "here's the answer" },
      ]),
    ]);

    const detail = buildTurnInspectorDetail(0, g);

    expect(detail.rounds[0].response.reasoning).toEqual([{ kind: "text", text: "let me think" }]);
    expect(detail.rounds[0].response.response).toEqual([{ kind: "text", text: "here's the answer" }]);
  });

  it("a second round's addedMessages contains only the tool result added since round 1, not the original user message again", () => {
    const g = group([
      userMessage("u1", "read then summarize"),
      assistantMessage("a1", [{ type: "toolCall", id: "call-1", name: "read_file", args: { path: "a.ts" } }]),
      toolResultMessage("t1", "call-1", "read_file", "file contents"),
      assistantMessage("a2", [{ type: "text", text: "summary" }]),
    ]);

    const detail = buildTurnInspectorDetail(0, g);

    expect(detail.rounds).toHaveLength(2);
    expect(detail.rounds[0].request.addedMessages).toEqual([{ kind: "text", text: "read then summarize" }]);
    expect(detail.rounds[1].request.addedMessages).toEqual([]);
    expect(detail.rounds[1].request.toolCalls).toHaveLength(1);
    expect(detail.rounds[1].request.toolCalls[0].name).toBe("read_file");
  });

  // message-types.md "ThinkingContent" / "ToolCall": thinking text lives in
  // `thinking`, tool arguments in `arguments`.
  it("reads ThinkingContent.thinking and ToolCall.arguments per pi's published schema", () => {
    const g = group([
      userMessage("u1"),
      assistantMessage("a1", [
        { type: "thinking", thinking: "check the file", thinkingSignature: "opaque" },
        { type: "toolCall", id: "call-1", name: "read", arguments: { path: "a.ts" } },
      ]),
      toolResultMessage("t1", "call-1", "read", [{ type: "text", text: "file contents" }]),
      assistantMessage("a2", [{ type: "text", text: "done" }]),
    ]);

    const detail = buildTurnInspectorDetail(0, g);

    expect(detail.rounds[0].response.reasoning).toEqual([{ kind: "text", text: "check the file" }]);
    expect(detail.rounds[1].request.toolCalls[0].args).toEqual([{ kind: "text", text: expect.stringContaining("a.ts") }]);
  });

  // pi 1.5.2 length/overflow recovery (docs/compaction.md "Overflow and Length
  // Recovery Ordering"): the failed attempt and its tool results get
  // context_edit omissions, then a compaction, then the retry.
  describe("context_edit", () => {
    const recoveryTurn = (): PiRawEntry[] => [
      userMessage("u1", "write a long list"),
      assistantMessage("a1", [{ type: "toolCall", id: "call-1", name: "read", arguments: { path: "a.ts" } }]),
      toolResultMessage("t1", "call-1", "read", "contents"),
      assistantMessage("a2", [{ type: "text", text: "1. truncated" }]),
      { type: "context_edit", id: "e1", targetId: "a2", replacement: null },
      { type: "compaction", id: "c1", summary: "Summary of the work so far", firstKeptEntryId: "u1", tokensBefore: 10 },
      assistantMessage("a3", [{ type: "text", text: "1. retried" }]),
    ];

    it("marks an omitted response round, and leaves the others unmarked", () => {
      const entries = recoveryTurn();
      const detail = buildTurnInspectorDetail(0, group(entries), latestContextEdits(entries));

      expect(detail.rounds[1].response.contextEdit).toEqual({ kind: "omitted", note: expect.any(String) });
      expect(detail.rounds[0].response.contextEdit).toBeUndefined();
      expect(detail.rounds[2].response.contextEdit).toBeUndefined();
    });

    it("marks an omitted or replaced tool result on its tool call", () => {
      const entries = [
        ...recoveryTurn().slice(0, 4),
        { type: "context_edit", id: "e2", targetId: "t1", replacement: "shorter" },
      ];
      const detail = buildTurnInspectorDetail(0, group(entries), latestContextEdits(entries));

      expect(detail.rounds[1].request.toolCalls[0].contextEdit).toEqual({ kind: "replaced", note: expect.any(String) });
    });

    it("shows a compaction's summary as added text and no raw context_edit or metadata entry", () => {
      const entries = recoveryTurn();
      const detail = buildTurnInspectorDetail(0, group(entries), latestContextEdits(entries));

      expect(detail.rounds[2].request.addedMessages).toEqual([{ kind: "text", text: "Summary of the work so far" }]);
      expect(JSON.stringify(detail.rounds.map((r) => r.request))).not.toMatch(/targetId|firstKeptEntryId/);
    });
  });
});

// Ledger v2 task 6.3: each round's usage is its AssistantMessage's; usage pi
// logs on other entries is shown as usage outside the rounds.
describe("buildTurnInspectorDetail per-round usage", () => {
  const usage = (input: number, output: number, extra: Record<string, unknown> = {}) => ({
    input,
    output,
    cacheRead: 5,
    cacheWrite: 7,
    cacheWrite1h: 0,
    reasoning: 1,
    cost: { total: 0.25 },
    ...extra,
  });
  function usedAssistant(id: string, model: string, used: Record<string, unknown> | undefined): PiRawEntry {
    return { type: "message", id, message: { role: "assistant", model, content: [{ type: "text", text: id }], usage: used } };
  }

  it("gives each round its assistant message's figures and pi's own cost", () => {
    const g = group([userMessage("u1"), usedAssistant("a1", "m-a", usage(100, 10)), usedAssistant("a2", "m-b", usage(200, 20))]);

    const [first, second] = buildTurnInspectorDetail(0, g).rounds.map((round) => round.usage!);

    expect(first).toMatchObject({
      uncachedInput: { known: true, value: 100 },
      cacheRead: { known: true, value: 5 },
      cacheWrite: { known: true, value: 7 },
      extendedCacheWrite: { known: true, value: 0 },
      reasoning: { known: true, value: 1 },
      output: { known: true, value: 10 },
      reportedCostUsd: { known: true, value: 0.25 },
      model: "m-a",
    });
    expect(first.costAiCredits.known).toBe(false);
    expect(second.output).toEqual({ known: true, value: 20 });
    expect(second.model).toBe("m-b");
  });

  it("makes a round whose message has no usage unknown with a reason, never 0", () => {
    const g = group([userMessage("u1"), usedAssistant("a1", "m-a", undefined)]);

    const round = buildTurnInspectorDetail(0, g).rounds[0].usage!;

    expect(round.output).toEqual({ known: false, reason: expect.stringContaining("did not include a numeric usage figure") });
    expect(round.reportedCostUsd?.known).toBe(false);
  });

  it("shows usage on entries that are no round (tool result, usage entry, summary, leading entries) outside the rounds, so rounds plus it make the turn", () => {
    const g: PiTurnGroup = {
      userMessageEntry: userMessage("u1"),
      precedingEntries: [{ type: "usage", id: "w0", kind: "cache_warm", model: "m-a", usage: usage(0, 0, { reasoning: undefined }) }],
      entries: [
        userMessage("u1"),
        usedAssistant("a1", "m-a", usage(100, 10)),
        { type: "message", id: "t1", message: { role: "toolResult", toolCallId: "c1", toolName: "task", content: [], isError: false, usage: usage(30, 3) } },
        { type: "compaction", id: "c1", summary: "short", usage: usage(40, 4) },
        usedAssistant("a2", "m-a", usage(200, 20)),
      ],
    };

    const detail = buildTurnInspectorDetail(0, g);
    const turn = extractTurnUsage(g);

    expect(detail.usageOutsideRounds).toMatchObject({ records: 3, usage: { uncachedInput: { known: true, value: 70 }, output: { known: true, value: 7 } } });
    expect(detail.usageOutsideRounds!.reason).toMatch(/tool result/);
    for (const figure of ["uncachedInput", "cacheRead", "cacheWrite", "output", "reasoning", "extendedCacheWrite"] as const) {
      const parts = [...detail.rounds.map((round) => round.usage![figure]!), detail.usageOutsideRounds!.usage[figure]!];
      const sum = parts.reduce((total, part) => total + (part.known ? part.value : Number.NaN), 0);
      expect(turn[figure]).toEqual({ known: true, value: sum });
    }
    expect(detail.usageOutsideRounds!.usage.reportedCostUsd).toEqual({ known: true, value: 0.75 });
  });

  it("has no usage outside the rounds when only assistant messages carry usage", () => {
    const g = group([userMessage("u1"), usedAssistant("a1", "m-a", usage(1, 1))]);

    expect(buildTurnInspectorDetail(0, g).usageOutsideRounds).toBeUndefined();
  });
});
