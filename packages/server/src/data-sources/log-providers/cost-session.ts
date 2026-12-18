// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Session, Turn } from "@agent-cost-analyzer/domain";

// Session cache §13: the cost-only shape of a session, for the cost answers
// over many sessions (cost cube, cost rollup, statements, estimates). It keeps
// what they read: per-turn usage (subagent runs included), model, times,
// workspace and triggered event, and the session's identity, start, title,
// AI Credits and spend. It leaves out the tool-call audit and the text, which
// only the full read holds, and says so per turn: unknown, never empty.
// A provider's cost build and a projection of its full read both end here, so
// the two cannot drift (cost-session-read.equivalence.test.ts).

export const COST_READ_TOOL_CALLS_REASON =
  "This is a cost-only read: the turn's tool calls were not read, so they are unknown here, not zero.";
export const COST_READ_TEXT_REASON = "This is a cost-only read: the turn's prompt and response text were not read.";

function costTurnOf(turn: Turn): Turn {
  const cost: Turn = {
    ...turn,
    userMessage: "",
    assistantResponse: "",
    toolCalls: [],
    textUnavailableReason: COST_READ_TEXT_REASON,
    toolCallsUnavailableReason: COST_READ_TOOL_CALLS_REASON,
  };
  delete cost.subagentRunGaps;
  delete cost.subagentRunsRead;
  delete cost.subagentRunsByTime;
  return cost;
}

/** The session with only what cost answers read. Pure and idempotent. */
export function costSessionOf(session: Session): Session {
  const cost: Session = { ...session, turns: session.turns.map(costTurnOf) };
  delete cost.toolInventory;
  delete cost.systemPrompt;
  delete cost.systemPromptNote;
  return cost;
}
