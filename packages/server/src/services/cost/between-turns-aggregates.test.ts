// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import {
  BETWEEN_TURNS_MODEL_ID,
  costRollupSchema,
  sessionCostSchema,
  type InsightsDataset,
  type Session,
} from "@agent-cost-analyzer/domain";
import { analyzeSession, providerSessions, turn, usage } from "../../test-support/insights-fakes.js";
import { AnomalyDetector } from "../insights/anomaly-detector.js";
import { BehaviorChangeDetector } from "../insights/behavior-change-detector.js";
import { buildInsightRows, type ProviderSessions } from "../insights/insights-dataset-builder.js";
import { buildCostRollup } from "./cost-rollup-builder.js";
import { buildSessionCost } from "./session-cost-builder.js";
import { buildTurnSeries } from "./turn-series-builder.js";

// Turn-keyed aggregates with one session whose turns cost 1 and 2 AI
// Credits and whose running total is 5 (owner's decisions, 2026-12-16, 5).

const REASON = "Background subagent runs kept working between turns.";

function gapSession(id = "gap", startedAt = "2026-11-03T09:00:00.000Z"): Session {
  const turns = [
    { ...turn(0, [], usage({ uncached: 100, read: 900, output: 100, credits: 1 })), startedAt },
    { ...turn(1, [], usage({ uncached: 100, read: 900, output: 100, credits: 2 })), startedAt },
  ];
  return {
    ...analyzeSession(id, startedAt, turns),
    providerId: "vscode",
    costAiCredits: { known: true, value: 5 },
    betweenTurnsSpend: { aiCredits: 2, sessionTotalAiCredits: 5, reason: REASON },
  };
}

// The same session with nothing spent between turns.
function plainSession(): Session {
  const session = gapSession("plain");
  delete session.betweenTurnsSpend;
  return { ...session, costAiCredits: { known: true, value: 3 } };
}

function datasetOf(sources: ProviderSessions[]): InsightsDataset {
  const rows = buildInsightRows(sources);
  return { generatedAt: "2026-11-04T00:00:00.000Z", providers: [], ...rows, findings: [] };
}

describe("get_session_cost with spend between turns", () => {
  const cost = sessionCostSchema.parse(buildSessionCost(gapSession()));
  const plain = buildSessionCost(plainSession());

  it("counts the amount in the money totals and the turns only in coverage", () => {
    expect(cost.totals.aiCredits).toEqual({ value: 5, knownTurns: 2, turns: 2, estimated: false });
    expect(cost.cost.billed.amounts[0]!.amount).toBe(5);
    expect(cost.cost.preferred.amounts[0]!.amount).toBe(5);
    expect(cost.cost.preferred.turns).toBe(2);
    expect(cost.cost.preferred.knownTurns).toBe(2);
    expect(cost.turnCount).toBe(2);
  });

  it("names the amount and its reason", () => {
    expect(cost.betweenTurns).toEqual({ aiCredits: 2, reason: REASON });
    expect(plain.betweenTurns).toBeUndefined();
  });

  it("leaves token measures, the cache hit ratio, the ranking and the top turns as they were", () => {
    expect(cost.totals.output).toEqual(plain.totals.output);
    expect(cost.totals.inputTokens).toEqual(plain.totals.inputTokens);
    expect(cost.cacheHitRatio).toBe(plain.cacheHitRatio);
    expect(cost.rankedBy).toBe("aiCredits");
    expect(cost.topTurns).toHaveLength(2);
    expect(cost.topTurns.map((row) => row.turnIndex)).toEqual([1, 0]);
  });

  it("has a by-model entry for the placeholder at 2 with no turns", () => {
    const placeholder = cost.byModel.find((entry) => entry.model === BETWEEN_TURNS_MODEL_ID);
    expect(placeholder).toMatchObject({ turns: 0, aiCredits: 2, inputTokens: null, output: null });
    expect(placeholder!.cost).toMatchObject({ turns: 0, knownTurns: 0, betweenTurnsSessions: 1 });
    expect(placeholder!.cost.amounts).toEqual([{ currency: "AI_CREDITS", amount: 2, knownTurns: 0, betweenTurnsSessions: 1 }]);
    expect(cost.byModel.find((entry) => entry.model === "m")).toMatchObject({ turns: 2, aiCredits: 3 });
  });
});

describe("get_turn_series with spend between turns", () => {
  it("lists the turns only", () => {
    const series = buildTurnSeries(gapSession());
    expect(series.turns.map((row) => row.turnIndex)).toEqual([0, 1]);
    expect(series.totalTurns).toBe(2);
  });
});

describe("get_cost_rollup with spend between turns", () => {
  const rollup = costRollupSchema.parse(buildCostRollup(datasetOf([providerSessions([gapSession()], "vscode", "VS Code")])));

  it("totals 5 AI Credits over 2 turns", () => {
    expect(rollup.totals.aiCredits).toEqual({ value: 5, knownTurns: 2, turns: 2, estimated: false });
    expect(rollup.turnCount).toBe(2);
    expect(rollup.cost.billed.amounts[0]!.amount).toBe(5);
    expect(rollup.cost.billed.turns).toBe(2);
    expect(rollup.betweenTurns).toEqual({ aiCredits: 2, sessions: 1 });
  });

  it("keeps token measures and the cache hit ratio over the turns", () => {
    const plain = buildCostRollup(datasetOf([providerSessions([plainSession()], "vscode", "VS Code")]));
    expect(rollup.totals.output).toEqual(plain.totals.output);
    expect(rollup.totals.inputTokens).toEqual(plain.totals.inputTokens);
    expect(rollup.cacheHitRatio).toBe(plain.cacheHitRatio);
    expect(rollup.rankedBy).toBe("aiCredits");
    expect(plain.betweenTurns).toBeUndefined();
  });

  it("puts 2 on the placeholder model, 5 on the day and the session, and turns count turns", () => {
    expect(rollup.byModel.find((entry) => entry.model === BETWEEN_TURNS_MODEL_ID)).toMatchObject({ turns: 0, aiCredits: 2 });
    expect(rollup.daily).toEqual([expect.objectContaining({ date: "2026-11-03", sessions: 1, turns: 2, aiCredits: 5 })]);
    expect(rollup.topSessions[0]).toMatchObject({ sessionId: "gap", turns: 2, aiCredits: 5 });
    expect(rollup.byProvider[0]).toMatchObject({ turns: 2, aiCredits: 5 });
  });

  it("counts the row in group money but not in group turns, and leaves it out of the reconciliation", () => {
    for (const groups of [rollup.byRepository, rollup.byProject, rollup.byChannel, rollup.byVendor]) {
      const turns = groups.reduce((sum, group) => sum + group.turns, 0);
      const amount = groups.reduce((sum, group) => sum + (group.cost.billed.amounts[0]?.amount ?? 0), 0);
      expect(turns).toBe(2);
      expect(amount).toBe(5);
    }
    // Without attribution the turns' channel is unknown, so the row's
    // github-copilot group holds only the amount between turns.
    const copilot = rollup.byChannel.find((group) => group.key === "github-copilot")!;
    expect(copilot.turns).toBe(0);
    expect(copilot.cost.billed).toMatchObject({
      turns: 0,
      knownTurns: 0,
      betweenTurnsSessions: 1,
      amounts: [{ currency: "AI_CREDITS", amount: 2, knownTurns: 0, betweenTurnsSessions: 1 }],
      usd: 0.02,
    });
    expect(copilot.cost.reported).toMatchObject({ turns: 0, knownTurns: 0, amounts: [], usd: null });
    expect(copilot.cost.reported.betweenTurnsSessions).toBeUndefined();
    expect(rollup.reconciliation.every((row) => row.model !== BETWEEN_TURNS_MODEL_ID)).toBe(true);
  });
});

describe("findings with spend between turns", () => {
  // Eight ordinary sessions, then the one with spend between turns.
  function ordinary(index: number): Session {
    const credits = [1, 1.1, 0.9, 1, 1.2, 0.8, 1.05, 0.95][index]!;
    const output = [10, 11, 9, 10, 12, 8, 10.5, 9.5][index]!;
    const startedAt = `2026-11-0${(index % 2) + 1}T0${index}:00:00.000Z`;
    return analyzeSession(`s${index}`, startedAt, [{ ...turn(0, [], usage({ credits, output })), startedAt }]);
  }
  const sessions = [...Array.from({ length: 8 }, (_, index) => ordinary(index)), gapSession("gap", "2026-11-05T09:00:00.000Z")];
  const sources = [providerSessions(sessions, "vscode", "VS Code")];
  const input = { sources, rows: buildInsightRows(sources) };

  it("the anomaly cost metric counts the amount; the output metric is the turns' own", () => {
    const findings = new AnomalyDetector().detect(input);
    const cost = findings.find((finding) => finding.sessionKey === "vscode:gap" && finding.category === "cost-outlier");
    const output = findings.find((finding) => finding.sessionKey === "vscode:gap" && finding.category === "output-outlier");
    expect(cost?.why).toMatch(/^AI Credits 5\.00 /);
    expect(output?.why).toMatch(/^Output tokens 200 /);
  });

  it("behavior change sees no new model at the between-turns row", () => {
    const findings = new BehaviorChangeDetector().detect(input);
    expect(findings.filter((finding) => finding.title.includes(BETWEEN_TURNS_MODEL_ID))).toEqual([]);
  });
});
