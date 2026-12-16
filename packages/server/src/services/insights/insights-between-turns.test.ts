// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { BETWEEN_TURNS_MODEL_ID, CHANNEL, insightTurnRowSchema, isTurnRow, unavailableTokenCount, type Session } from "@agent-cost-analyzer/domain";
import type { Attribution } from "../cost-attribution/session-attributor.js";
import { analyzeSession, providerSessions, turn, usage } from "../../test-support/insights-fakes.js";
import {
  BETWEEN_TURNS_PRICED_UNKNOWN_REASON,
  BETWEEN_TURNS_REPORTED_UNKNOWN_REASON,
  BETWEEN_TURNS_VENDOR_UNKNOWN_REASON,
  buildInsightRows,
  type RowAttributor,
} from "./insights-dataset-builder.js";

// The one "between turns" row per Agent Host session whose running total
// exceeds its turns (owner's decisions, 2026-12-16, 5 to 7).

const portal: Attribution = {
  repository: { attributed: true, repository: { key: "github.com/acme/portal", source: "git-remote", rootPath: "/work/portal" } },
  projectId: "portal",
  vendor: { known: true, vendorId: "openai", basis: "profile" },
  channel: { known: true, channel: "github-copilot" },
};
const attributor: RowAttributor = { session: () => portal, turn: () => portal };

const REASON = "Background subagent runs kept working between turns.";

function gapSession(overrides: Partial<Session> = {}): Session {
  const turns = [
    { ...turn(0, [], usage({ credits: 1 })), startedAt: "2026-11-03T09:00:00.000Z" },
    { ...turn(1, [], usage({ credits: 2 })), startedAt: "2026-11-03T09:30:00.000Z" },
  ];
  return {
    ...analyzeSession("s1", "2026-11-03T08:59:00.000Z", turns),
    costAiCredits: { known: true, value: 5 },
    betweenTurnsSpend: { aiCredits: 2, sessionTotalAiCredits: 5, reason: REASON },
    ...overrides,
  };
}

describe("the between-turns Insights row", () => {
  const rows = buildInsightRows([providerSessions([gapSession()], "vscode", "VS Code")], attributor);
  const between = rows.turns.filter((row) => !isTurnRow(row));

  it("adds one flagged row after turns 1 and 2", () => {
    expect(rows.turns).toHaveLength(3);
    expect(between).toHaveLength(1);
    expect(rows.turns.filter(isTurnRow).map((row) => row.turnIndex)).toEqual([0, 1]);
  });

  it("is keyed, numbered, dated and attributed as the owner decided", () => {
    const row = insightTurnRowSchema.parse(between[0]);
    expect(row).toMatchObject({
      key: "vscode:s1:between",
      sessionKey: "vscode:s1",
      turnIndex: 2,
      betweenTurns: true,
      model: BETWEEN_TURNS_MODEL_ID,
      repositoryKey: "github.com/acme/portal",
      projectId: "portal",
      vendorId: null,
      vendorUnknownReason: BETWEEN_TURNS_VENDOR_UNKNOWN_REASON,
      channel: CHANNEL.githubCopilot,
      date: "2026-11-03",
      at: "2026-11-03T09:30:00.000Z",
      aiCredits: 2,
      estimated: false,
      toolCallCount: null,
    });
    expect(row.unattributedReason).toBeUndefined();
    expect(row.channelUnknownReason).toBeUndefined();
  });

  it("has the same repository and project as the session's turn rows", () => {
    const turnRows = rows.turns.filter(isTurnRow);
    for (const turnRow of turnRows) {
      expect(between[0]!.repositoryKey).toBe(turnRow.repositoryKey);
      expect(between[0]!.projectId).toBe(turnRow.projectId);
    }
  });

  it("has no tokens", () => {
    const row = between[0]!;
    expect([row.uncachedInput, row.cacheWrite, row.cacheRead, row.reasoning, row.output]).toEqual([null, null, null, null, null]);
    expect(row.lines).toBeUndefined();
  });

  it("is billed 2 AI Credits; reported and priced are unknown with a reason", () => {
    expect(between[0]!.cost).toEqual({
      billed: { known: true, amount: 2, currency: "AI_CREDITS", basis: "billed" },
      reported: { known: false, reason: BETWEEN_TURNS_REPORTED_UNKNOWN_REASON },
      priced: { known: false, reason: BETWEEN_TURNS_PRICED_UNKNOWN_REASON },
    });
  });

  it("makes the session row billed 5 with coverage of the 2 turns", () => {
    const cost = rows.sessions[0]!.cost!;
    expect(cost.billed.amounts).toEqual([{ currency: "AI_CREDITS", amount: 5, knownTurns: 2, betweenTurnsSessions: 1 }]);
    expect(cost.billed.turns).toBe(2);
    expect(cost.billed.knownTurns).toBe(2);
    expect(cost.preferred.amounts[0]!.amount).toBe(5);
    expect(cost.preferredBasisTurns).toEqual({ billed: 2, reported: 0, priced: 0, unknown: 0 });
  });

  it("adds no tool calls", () => {
    expect(rows.toolCalls).toEqual([]);
  });

  it("falls back to the session's start when the last turn has none", () => {
    const session = gapSession();
    session.turns = session.turns.map((value) => {
      const copy = { ...value };
      delete copy.startedAt;
      return copy;
    });
    const [row] = buildInsightRows([providerSessions([session], "vscode")], attributor).turns.filter((value) => !isTurnRow(value));
    expect(row).toMatchObject({ date: "2026-11-03", at: "2026-11-03T08:59:00.000Z" });
  });

  it("is not added for a session without spend between turns, nor for one whose cost is unknown", () => {
    const none = buildInsightRows([providerSessions([gapSession({ betweenTurnsSpend: undefined })], "vscode")], attributor);
    expect(none.turns.every(isTurnRow)).toBe(true);
    // The session builder never sets both, but an unknown cost must never meet an amount between turns.
    const unknownTurn = gapSession();
    unknownTurn.turns[1] = turn(1, [], usage({ credits: null }));
    unknownTurn.costAiCredits = unavailableTokenCount("unknown");
    const rowsOfUnknown = buildInsightRows([providerSessions([unknownTurn], "vscode")], attributor);
    expect(rowsOfUnknown.turns.every(isTurnRow)).toBe(true);
  });
});
