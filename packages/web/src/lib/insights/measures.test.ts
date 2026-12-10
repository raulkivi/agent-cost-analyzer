// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { findingRow, sampleInsightsDataset, turnRow } from "../../test-support/insights-fixture.js";
import {
  aiCreditsByDay,
  aiCreditsByDayModel,
  computeKpis,
  costTotalFor,
  countBy,
  formatCostTotal,
  sumWithCoverage,
  tokensByModel,
  tokensByModelBars,
  toolCallsByTool,
  topSessionsByCredits,
} from "./measures.js";

const dataset = sampleInsightsDataset();

describe("sumWithCoverage", () => {
  it("sums only known figures and reports how many were known", () => {
    expect(sumWithCoverage([1, null, 2.5], (value) => value)).toEqual({ total: 3.5, known: 2, count: 3 });
  });

  it("never turns an all-unknown sum into 0 coverage of something", () => {
    expect(sumWithCoverage([null, null], (value) => value)).toEqual({ total: 0, known: 0, count: 2 });
  });
});

describe("costTotalFor (step 15.6)", () => {
  it("totals the preferred figure per currency, with coverage, never summing unknown as 0", () => {
    const total = costTotalFor(dataset.turns, "preferred");
    expect(total).toMatchObject({ turns: 4, knownTurns: 3 });
    expect(total.amounts).toEqual([
      { currency: "AI_CREDITS", amount: 0.5, knownTurns: 1 },
      { currency: "USD", amount: 0.7, knownTurns: 2 },
    ]);
    expect(total.usd).toBeCloseTo(0.705);
  });

  it("totals one basis for a view (D3)", () => {
    const priced = costTotalFor(dataset.turns, "priced");
    expect(priced.knownTurns).toBe(3);
    expect(priced.amounts.map((amount) => amount.currency)).toEqual(["AI_CREDITS", "USD"]);
    expect(costTotalFor(dataset.turns, "billed").knownTurns).toBe(1);
  });

  it("counts a row without figures as unknown", () => {
    expect(costTotalFor([turnRow("cc:s9", 0)], "preferred")).toMatchObject({ turns: 1, knownTurns: 0, usd: null });
  });
});

describe("formatCostTotal", () => {
  it("shows each currency in its own unit, AI Credits to 2 decimals", () => {
    expect(formatCostTotal(costTotalFor(dataset.turns, "preferred"))).toBe("0.50 AI Credits + $0.70");
  });

  it("is a dash, never 0, when nothing is known", () => {
    expect(formatCostTotal(costTotalFor([turnRow("cc:s9", 0)], "preferred"))).toBe("—");
  });
});

describe("computeKpis", () => {
  it("summarizes the possible rows", () => {
    const kpis = computeKpis(dataset);
    expect(kpis).toMatchObject({
      sessions: 3,
      turns: 4,
      aiCredits: { total: 5.5, known: 3, count: 4 },
      output: { total: 200, known: 4, count: 4 },
      toolCalls: 3,
      failed: 1,
      knownOutcomes: 2,
      failureRate: 0.5,
      securityFindings: 1,
      securityFindingsBySeverity: { critical: 1, high: 0, medium: 0, low: 0, info: 0 },
    });
  });

  it("counts only security findings by severity, as the Security signals tile shows them", () => {
    const anomaly = findingRow("cc:s1", { kind: "anomaly", severity: "medium" });
    const kpis = computeKpis({ ...dataset, findings: [...dataset.findings, anomaly] });
    expect(kpis.securityFindings).toBe(1);
    expect(kpis.securityFindingsBySeverity.medium).toBe(0);
  });

  it("computes the cache hit ratio only over turns whose input figures are all known", () => {
    // 3 known turns × (read 800 / input 1000); the cc:s2 turn has an unknown cacheRead.
    expect(computeKpis(dataset).cacheHitRatio).toBeCloseTo(0.8);
    expect(computeKpis({ ...dataset, turns: [turnRow("x", 0, { cacheRead: null })] }).cacheHitRatio).toBeNull();
  });

  it("has a null failure rate when no outcome is known", () => {
    expect(computeKpis({ ...dataset, toolCalls: [dataset.toolCalls[2]!] }).failureRate).toBeNull();
  });
});

describe("chart measures", () => {
  it("adds up AI Credits per session date, oldest first, with coverage", () => {
    expect(aiCreditsByDay(dataset.sessions, dataset.turns)).toEqual([
      { date: "2026-10-09", total: 5, known: 2, count: 2 },
      { date: "2026-10-10", total: 0.5, known: 1, count: 2 },
    ]);
  });

  // Charts-core §2 and §7 (W10): a day is known, partly known or unknown, and none is left out.
  it("turns each day into a known, partly known or unknown period, keeping its coverage", () => {
    const model = aiCreditsByDayModel([
      { date: "2026-10-09", total: 5, known: 2, count: 2 },
      { date: "2026-10-10", total: 0.5, known: 1, count: 2 },
      { date: "2026-10-11", total: 0, known: 0, count: 3 },
    ]);
    expect([model.title, model.unit, model.periodLabel, model.valueLabel]).toEqual(["AI Credits by day", "AI_CREDITS", "Day", "AI Credits"]);
    expect(model.columns.map(({ period }) => [period.key, period.label])).toEqual([["2026-10-09", "10-09"], ["2026-10-10", "10-10"], ["2026-10-11", "10-11"]]);
    expect(model.columns.map(({ datum }) => datum)).toMatchObject([
      { kind: "known", value: 5, coverage: { known: 2, total: 2 } },
      { kind: "partial", value: 0.5, coverage: { known: 1, total: 2 } },
      { kind: "unknown", coverage: { known: 0, total: 3 } },
    ]);
    expect(model.columns[2]!.datum).not.toHaveProperty("value");
  });

  it("keeps no days when there are none", () => {
    expect(aiCreditsByDayModel([]).columns).toEqual([]);
  });

  it("breaks tokens down per model, largest first", () => {
    const rows = tokensByModel(dataset.turns);
    expect(rows.map((row) => row.model)).toEqual(["claude", "gpt-5"]);
    // Each type carries how many of the model's 3 turns report it (§7, W11): the third turn's cache read is unknown, and no turn reports reasoning.
    expect(rows[0]).toMatchObject({
      uncachedInput: { total: 300, known: 3, count: 3 },
      cacheWrite: { total: 300, known: 3, count: 3 },
      cacheRead: { total: 1600, known: 2, count: 3 },
      reasoning: { total: 0, known: 0, count: 3 },
      output: { total: 150, known: 3, count: 3 },
    });
  });

  // Step 10.19 (classic subagents plan §4.5): a turn's subagent runs count under their own model.
  it("sums tokens by each cost line's model, so a subagent run's model gets its own tokens", () => {
    const first = dataset.turns[0];
    const line = (model: string, uncachedInput: number, subagent: boolean) => ({
      model,
      uncachedInput,
      cacheWrite: 0,
      cacheRead: 0,
      reasoning: null,
      output: 0,
      aiCredits: null,
      subagent,
    });
    const withRun = { ...first!, model: "claude", uncachedInput: 150, cacheWrite: 0, cacheRead: 0, reasoning: null, output: 0, lines: [line("claude", 100, false), line("haiku-run", 50, true)] };
    const rows = tokensByModel([withRun]);
    expect(rows.map((row) => [row.model, row.uncachedInput.total])).toEqual([
      ["claude", 100],
      ["haiku-run", 50],
    ]);
  });

  it("draws a token type some turns lack as partial and one no turn reports as unknown, never as a complete or zero figure", () => {
    const series = [
      { key: "uncachedInput" as const, label: "Uncached input" },
      { key: "cacheRead" as const, label: "Cache read" },
      { key: "reasoning" as const, label: "Reasoning" },
    ];
    const model = tokensByModelBars(tokensByModel(dataset.turns), series);
    expect(model.title).toBe("Tokens by model");
    const claude = model.rows[0]!;
    expect(claude.parts.map((part) => [part.series, part.datum.kind])).toEqual([
      ["uncachedInput", "known"],
      ["cacheRead", "partial"],
      ["reasoning", "unknown"],
    ]);
    expect(claude.parts[1]!.datum).toMatchObject({ value: 1600, coverage: { known: 2, total: 3 } });
    expect(claude.datum.kind).toBe("partial");
  });

  it("counts tool calls per tool as succeeded / failed / unknown", () => {
    expect(toolCallsByTool(dataset.toolCalls)).toEqual([
      { name: "Bash", succeeded: 1, failed: 1, unknown: 0 },
      { name: "run_in_terminal", succeeded: 0, failed: 0, unknown: 1 },
    ]);
  });

  it("counts by an arbitrary key, skipping rows without one, largest first", () => {
    expect(countBy(dataset.toolCalls, (call) => call.program)).toEqual([
      { key: "curl", count: 1 },
      { key: "npm", count: 1 },
      { key: "rg", count: 1 },
    ]);
    expect(countBy(dataset.toolCalls, (call) => call.failureCategory)).toEqual([{ key: "command-not-found", count: 1 }]);
  });

  it("ranks sessions by known AI Credits", () => {
    const top = topSessionsByCredits(dataset.sessions, dataset.turns, 2);
    expect(top.map((row) => [row.session.key, row.aiCredits.total, row.turns])).toEqual([
      ["cc:s1", 5, 2],
      ["vs:s3", 0.5, 1],
    ]);
  });
});
