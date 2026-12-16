// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { BETWEEN_TURNS_MODEL_ID, type CostFigure, type InsightTurnRow } from "@agent-cost-analyzer/domain";
import { sampleInsightsDataset, session, turnRow } from "../../test-support/insights-fixture.js";
import { FIELD, createInsightsModel } from "./insights-model.js";
import { aiCreditsByDay, computeKpis, costTotalFor, tokensByModel, topSessionsByCredits } from "./measures.js";

// Spend between turns (owner's decisions, 2026-12-16): an Agent Host session
// with turns of 1 and 2 AI Credits and a running total of 5 has one flagged
// "between turns" row of 2. Money measures count it; turn counts, token
// measures and coverage do not.

const billed = (amount: number): CostFigure => ({ known: true, amount, currency: "AI_CREDITS", basis: "billed" });
const unknown = (reason: string): CostFigure => ({ known: false, reason });
const copilot = { model: "gpt-6-luna", vendorId: "openai", channel: "github-copilot" } as const;

const sessions = [session("vs:s4", { date: "2026-11-03", channel: "github-copilot" })];
const turns: InsightTurnRow[] = [
  turnRow("vs:s4", 0, { ...copilot, aiCredits: 1, cost: { billed: billed(1), reported: unknown("none"), priced: unknown("none") } }),
  turnRow("vs:s4", 1, { ...copilot, aiCredits: 2, cost: { billed: billed(2), reported: unknown("none"), priced: unknown("none") } }),
];
const between = turnRow("vs:s4", 2, {
  key: "vs:s4:between",
  model: BETWEEN_TURNS_MODEL_ID,
  uncachedInput: null,
  cacheWrite: null,
  cacheRead: null,
  reasoning: null,
  output: null,
  aiCredits: 2,
  toolCallCount: null,
  vendorId: null,
  vendorUnknownReason: "no turn",
  channel: "github-copilot",
  betweenTurns: true,
  cost: { billed: billed(2), reported: unknown("no log cost"), priced: unknown("no tokens") },
});
const rows = [...turns, between];
const view = { sessions, turns: rows, toolCalls: [], findings: [] };

describe("web measures with spend between turns", () => {
  it("counts 2 turns and 5 AI Credits over 2 of 2 known turns", () => {
    const kpis = computeKpis(view);
    expect(kpis.turns).toBe(2);
    expect(kpis.aiCredits).toEqual({ total: 5, known: 2, count: 2 });
    expect(kpis.output).toEqual({ total: 100, known: 2, count: 2 });
    expect(kpis.cacheHitRatio).toBe(computeKpis({ ...view, turns }).cacheHitRatio);
  });

  it("leaves the row out of tokens by model", () => {
    const models = tokensByModel(rows);
    expect(models.map((row) => row.model)).toEqual(["gpt-6-luna"]);
    expect(models).toEqual(tokensByModel(turns));
  });

  it("adds the amount to its session's day and to the session's AI Credits, not to their turns", () => {
    expect(aiCreditsByDay(sessions, rows)).toEqual([{ date: "2026-11-03", total: 5, known: 2, count: 2 }]);
    expect(topSessionsByCredits(sessions, rows, 5)).toEqual([{ session: sessions[0], aiCredits: { total: 5, known: 2, count: 2 }, turns: 2 }]);
  });

  it("totals the cost at 5 over 2 known turns, naming the session's spend between turns", () => {
    for (const basis of ["preferred", "billed"] as const) {
      const total = costTotalFor(rows, basis);
      expect(total).toMatchObject({ turns: 2, knownTurns: 2, betweenTurnsSessions: 1 });
      expect(total.amounts).toEqual([{ currency: "AI_CREDITS", amount: 5, knownTurns: 2, betweenTurnsSessions: 1 }]);
    }
    expect(costTotalFor(rows, "priced")).toMatchObject({ turns: 2, knownTurns: 0, amounts: [] });
  });

  it("shows the placeholder model as Between turns in the Model field", () => {
    const model = createInsightsModel({ ...sampleInsightsDataset(), sessions, turns: rows, toolCalls: [], findings: [] });
    const field = model.fields.find((candidate) => candidate.id === FIELD.model)!;
    expect(field.display?.(BETWEEN_TURNS_MODEL_ID)).toBe("Between turns");
    expect(field.display?.("gpt-6-luna")).toBe("gpt-6-luna");
  });
});
