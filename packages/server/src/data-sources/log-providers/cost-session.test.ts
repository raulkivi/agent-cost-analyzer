// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Session, Turn } from "@agent-cost-analyzer/domain";
import { describe, expect, it } from "vitest";
import { analyzeSession, turn } from "../../test-support/insights-fakes.js";
import { COST_READ_TEXT_REASON, COST_READ_TOOL_CALLS_REASON, costSessionOf } from "./cost-session.js";
import { canReadCostSession, readCostSessionFrom, type LogProvider } from "./log-provider.js";

// Session cache §13: the cost-only shape of a session. It keeps every field a
// cost answer reads and marks the audit it leaves out as unknown, never empty.

function auditedTurn(index: number): Turn {
  return {
    ...turn(index),
    explanation: "usage sentence",
    userMessage: "a prompt",
    assistantResponse: "an answer",
    toolCalls: [{ name: "Bash", argsSummary: "ls", resultSummary: "ok" } as Turn["toolCalls"][number]],
    triggeredEvent: "compaction",
    startedAt: "2026-12-01T10:00:00.000Z",
    subagentRunsRead: ["a0000000000000001"],
    subagentRunsByTime: ["a0000000000000002"],
    subagentRunGaps: [{ runId: "a0000000000000003", reason: "unreadable" }] as Turn["subagentRunGaps"],
  };
}

function auditedSession(): Session {
  return {
    ...analyzeSession("s1", "2026-12-01T09:00:00.000Z", [auditedTurn(0), auditedTurn(1)]),
    toolInventory: [{ name: "Bash" }] as Session["toolInventory"],
    systemPrompt: [{ kind: "instructions" }] as unknown as Session["systemPrompt"],
    systemPromptNote: "a note",
  };
}

describe("costSessionOf", () => {
  it("keeps the session's and each turn's cost fields", () => {
    const session = auditedSession();
    const cost = costSessionOf(session);

    const sessionFields = (value: Session) => ({ ...value, turns: undefined, toolInventory: undefined, systemPrompt: undefined, systemPromptNote: undefined });
    expect(sessionFields(cost)).toEqual(sessionFields(session));
    expect(cost.turns.map(({ index, usage, explanation, triggeredEvent, startedAt }) => ({ index, usage, explanation, triggeredEvent, startedAt }))).toEqual(
      session.turns.map(({ index, usage, explanation, triggeredEvent, startedAt }) => ({ index, usage, explanation, triggeredEvent, startedAt })),
    );
  });

  it("leaves out the tool calls, the text and the subagent audit, and says why", () => {
    const cost = costSessionOf(auditedSession());

    expect(cost.toolInventory).toBeUndefined();
    expect(cost.systemPrompt).toBeUndefined();
    expect(cost.systemPromptNote).toBeUndefined();
    for (const costTurn of cost.turns) {
      expect(costTurn).toMatchObject({
        userMessage: "",
        assistantResponse: "",
        toolCalls: [],
        toolCallsUnavailableReason: COST_READ_TOOL_CALLS_REASON,
        textUnavailableReason: COST_READ_TEXT_REASON,
      });
      expect(costTurn.subagentRunsRead).toBeUndefined();
      expect(costTurn.subagentRunsByTime).toBeUndefined();
      expect(costTurn.subagentRunGaps).toBeUndefined();
    }
  });

  it("is idempotent and leaves its input unchanged", () => {
    const session = auditedSession();
    const before = structuredClone(session);
    const once = costSessionOf(session);

    expect(costSessionOf(once)).toEqual(once);
    expect(session).toEqual(before);
  });
});

describe("readCostSessionFrom", () => {
  const full = auditedSession();
  const base: LogProvider = {
    id: "fake",
    label: "Fake",
    checkAvailability: async () => ({ available: true }),
    listSessions: async () => [],
    readSession: async (id) => (id === "s1" ? full : null),
    readTurnDetail: async () => null,
  };

  it("uses the provider's cost read when it has one", async () => {
    const own = costSessionOf(full);
    const provider = { ...base, readCostSession: async () => own };

    expect(canReadCostSession(provider)).toBe(true);
    await expect(readCostSessionFrom(provider, "s1")).resolves.toBe(own);
  });

  it("falls back to the full read for a provider without one", async () => {
    expect(canReadCostSession(base)).toBe(false);
    await expect(readCostSessionFrom(base, "s1")).resolves.toBe(full);
    await expect(readCostSessionFrom(base, "missing")).resolves.toBeNull();
  });
});
