// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import {
  BETWEEN_TURNS_MODEL_ID,
  costComparisonSchema,
  costEstimateSchema,
  costSeriesSchema,
  costVarianceSchema,
  isTurnRow,
  parseStatementPeriod,
  projectCostSchema,
  statementSchema,
  type CostFigure,
  type Project,
  type Session,
  type TurnCostFigures,
} from "@agent-cost-analyzer/domain";
import { analyzeSession, providerSessions, turn, usage } from "../../test-support/insights-fakes.js";
import { buildCostEstimate, ESTIMATE_BETWEEN_TURNS_LEFT_OUT_REASON } from "../billing/estimate-builder.js";
import { buildStatement } from "../billing/statement-builder.js";
import type { Attribution } from "../cost-attribution/session-attributor.js";
import { buildInsightRows, type RowAttributor } from "../insights/insights-dataset-builder.js";
import { PriceChangeDetector, type ObservedTurn } from "../pricing/price-change-detector.js";
import type { TurnPricer } from "../pricing/turn-cost-figures.js";
import { buildCostComparison } from "./comparison-builder.js";
import { buildCostCube, type CostCube } from "./cost-cube.js";
import { buildProjectCost } from "./project-cost-builder.js";
import { buildCostSeries } from "./time-series-builder.js";
import { buildCostVariance } from "./variance-analyzer.js";

// Cube consumers with one Agent Host session in project "portal" whose
// turns cost 1 and 2 AI Credits and whose running total is 5.

const portal: Attribution = {
  repository: { attributed: true, repository: { key: "github.com/acme/portal", source: "git-remote", rootPath: "/work/portal" } },
  projectId: "portal",
  vendor: { known: true, vendorId: "openai", basis: "profile" },
  channel: { known: true, channel: "github-copilot" },
};
const attributor: RowAttributor = { session: () => portal, turn: () => portal };

// Billed from the log; priced at 1 AI Credit per AI Credit billed, all on uncached input.
const pricer: TurnPricer = {
  figuresFor(_providerId, _session, value): TurnCostFigures {
    const credits = value.usage.costAiCredits.known ? value.usage.costAiCredits.value : 0;
    const billedFigure: CostFigure = { known: true, amount: credits, currency: "AI_CREDITS", basis: "billed" };
    const pricedFigure: CostFigure = {
      known: true,
      amount: credits,
      currency: "AI_CREDITS",
      basis: "priced",
      priceVersionIds: ["v1"],
      byTokenType: { uncachedInput: credits, cacheRead: 0, cacheWrite: 0, output: 0 },
    };
    return { billed: billedFigure, reported: { known: false, reason: "Copilot reports no cost." }, priced: pricedFigure };
  },
};

const AT = "2026-10-15T09:00:00.000Z";

function session(id: string, between: boolean): Session {
  const turns = [
    { ...turn(0, [], usage({ credits: 1 })), startedAt: AT },
    { ...turn(1, [], usage({ credits: 2 })), startedAt: AT },
  ];
  return {
    ...analyzeSession(id, AT, turns),
    costAiCredits: { known: true, value: between ? 5 : 3 },
    ...(between ? { betweenTurnsSpend: { aiCredits: 2, sessionTotalAiCredits: 5, reason: "Runs between turns." } } : {}),
  };
}

function cubeOf(between: boolean): CostCube {
  const rows = buildInsightRows([providerSessions([session("s1", between)], "vscode", "VS Code")], attributor, pricer);
  return buildCostCube({ generatedAt: "2026-11-06T00:00:00.000Z", providers: [], ...rows, findings: [] });
}

const cube = cubeOf(true);
const plain = cubeOf(false);
const view = { basis: "preferred", pricing: "as-of-use", currency: "native" } as const;
const OCTOBER = { since: "2026-10-01", until: "2026-10-31" };
const aiCredits = (amounts: readonly { currency: string; amount: number }[]) => amounts.find((amount) => amount.currency === "AI_CREDITS")?.amount;

describe("the cost cube", () => {
  it("keeps the between-turns row and its flag", () => {
    expect(cube.rows).toHaveLength(3);
    expect(cube.rows.filter((row) => !isTurnRow(row))).toEqual([expect.objectContaining({ model: BETWEEN_TURNS_MODEL_ID, betweenTurns: true, projectId: "portal", date: "2026-10-15" })]);
  });
});

describe("cost series and project cost", () => {
  it("the series totals include 2; turns and coverage count turns only", () => {
    const series = costSeriesSchema.parse(buildCostSeries(cube, { ...view, bucket: "day", ...OCTOBER, groupBy: "project", ids: ["portal"] }, []));
    expect(aiCredits(series.total.amounts)).toBe(5);
    expect(series.turns).toBe(2);
    expect(series.series[0]!).toMatchObject({ turns: 2, coverage: { preferred: { turns: 2, knownTurns: 2 } } });
    expect(aiCredits(series.series[0]!.total.amounts)).toBe(5);
    const point = series.points.find((value) => value.period === "2026-10-15")!;
    expect(point.turns).toBe(2);
    expect(aiCredits(point.cost.amounts)).toBe(5);
    expect(aiCredits(series.totals.billed.amounts)).toBe(5);
    expect(series.totals.billed.turns).toBe(2);
  });

  it("the project totals include 2; token types and top sessions count turns only", () => {
    const project = projectCostSchema.parse(buildProjectCost(cube, { ...view, bucket: "month", ...OCTOBER, projectId: "portal", projectName: "Portal" }, []));
    expect(aiCredits(project.total.amounts)).toBe(5);
    expect(project.byTokenType.map((entry) => entry.model)).toEqual(["m"]);
    expect(project.byTokenType[0]!.turns).toBe(2);
    expect(project.topSessions[0]).toMatchObject({ turns: 2, coverage: { preferred: { turns: 2, knownTurns: 2 } } });
    expect(aiCredits(project.topSessions[0]!.cost.amounts)).toBe(5);
    const placeholder = project.byVendor.flatMap((vendor) => vendor.models).find((model) => model.key === BETWEEN_TURNS_MODEL_ID)!;
    expect(placeholder).toMatchObject({ label: "Between turns", turns: 0, sessions: 1, coverage: { preferred: { turns: 0, knownTurns: 0 } } });
    expect(placeholder.cost).toMatchObject({ turns: 0, knownTurns: 0, betweenTurnsSessions: 1, amounts: [{ currency: "AI_CREDITS", amount: 2, knownTurns: 0, betweenTurnsSessions: 1 }] });
  });

  it("labels the placeholder model Between turns in a series by model, keyed by its id", () => {
    const series = costSeriesSchema.parse(buildCostSeries(cube, { ...view, bucket: "month", ...OCTOBER, groupBy: "model" }, []));
    expect(series.series.map((line) => [line.key, line.label])).toContainEqual([BETWEEN_TURNS_MODEL_ID, "Between turns"]);
    expect(series.series.map((line) => [line.key, line.label])).toContainEqual(["m", "m"]);
  });

  it("compare_costs totals include 2; turns and per-turn figures count turns only", () => {
    const comparison = costComparisonSchema.parse(
      buildCostComparison(cube, { ...view, groupBy: "project", ids: ["portal"], ...OCTOBER, comparePeriod: "previous" }),
    );
    const row = comparison.rows[0]!;
    expect(row.turns).toBe(2);
    expect(aiCredits(row.total.amounts)).toBe(5);
    expect(row.coverage.preferred).toEqual({ turns: 2, knownTurns: 2 });
    expect(aiCredits(row.perTurn)).toBe(2.5);
  });
});

describe("get_statement", () => {
  const project: Project = { id: "portal", name: "Portal", members: [{ repository: "github.com/acme/portal" }] };
  const inputs = { project, period: parseStatementPeriod("2026-10", "UTC")!, generatedAt: "2026-11-06T12:00:00.000Z", appVersion: "1", priceBookHash: "pb", projectsFileHash: "pf" };
  const statement = statementSchema.parse(buildStatement(cube, inputs));

  it("bills the placeholder on its own line of 2 AI Credits", () => {
    expect(statement.lines.find((line) => line.betweenTurns)).toEqual({
      key: `billed|AI_CREDITS|github-copilot|${BETWEEN_TURNS_MODEL_ID}|`,
      basis: "billed",
      currency: "AI_CREDITS",
      channel: "github-copilot",
      model: BETWEEN_TURNS_MODEL_ID,
      priceVersionId: null,
      sessions: 1,
      turns: 0,
      tokens: { uncachedInput: null, cacheRead: null, cacheWrite: null, reasoning: null, output: null },
      unitPrices: null,
      amount: 2,
      apiEquivalent: false,
      betweenTurns: true,
    });
    expect(statement.lines.filter((line) => !line.betweenTurns).every((line) => line.betweenTurns === undefined)).toBe(true);
  });

  it("totals 5 with coverage of the 2 turns", () => {
    expect(statement.totals).toEqual([{ currency: "AI_CREDITS", lines: 5, markup: 0, fixed: 0, total: 5 }]);
    expect(statement.coverage).toEqual({ turns: 2, knownTurns: 2 });
    expect(statement.unknown).toEqual([]);
  });
});

describe("estimate_cost", () => {
  const query = { target: { groupBy: "project" as const, id: "portal", name: "Portal" }, unit: "sessions" as const, planned: 1, weeks: 4 as const, now: new Date("2026-11-06T12:00:00.000Z") };

  it("leaves the amount out, keeps the units' known status and states what it left out", () => {
    const estimate = costEstimateSchema.parse(buildCostEstimate(cube, query));
    const without = buildCostEstimate(plain, query);
    expect(estimate.history).toEqual(without.history);
    expect(estimate.history).toMatchObject({ units: 1, knownUnits: 1, turns: 2 });
    expect(estimate.betweenTurnsLeftOut).toEqual({ aiCredits: 2, sessions: 1, reason: ESTIMATE_BETWEEN_TURNS_LEFT_OUT_REASON });
    expect(without.betweenTurnsLeftOut).toBeUndefined();
  });
});

describe("explain_cost_change", () => {
  it("leaves the row out of notExplained and of the costs and turns", () => {
    const query = { groupBy: "project" as const, id: "portal", periodA: { label: "2026-09", since: "2026-09-01", until: "2026-09-30" }, periodB: { label: "2026-10", ...OCTOBER }, currency: "native" as const };
    const variance = costVarianceSchema.parse(buildCostVariance(cube, query, []));
    expect(variance.notExplained.periodB).toEqual({ turns: 0 });
    expect(variance.currencies[0]).toMatchObject({ currency: "AI_CREDITS", costB: 3, turnsB: 2 });
    expect(variance).toEqual(buildCostVariance(plain, query, []));
  });
});

describe("the price-change detector", () => {
  it("skips between-turns rows even when they carry both figures", () => {
    const weeks = ["2026-10-05", "2026-10-12"];
    const figure = (amount: number, basis: "billed" | "priced"): CostFigure => ({ known: true, amount, currency: "AI_CREDITS", basis });
    const turns: ObservedTurn[] = weeks.flatMap((date) =>
      Array.from({ length: 25 }, (_, index) => ({
        date,
        model: BETWEEN_TURNS_MODEL_ID,
        channel: "github-copilot",
        sessionKey: `vscode:s${index}`,
        cost: { billed: figure(2, "billed"), reported: { known: false, reason: "n/a" }, priced: figure(1, "priced") },
        betweenTurns: true as const,
      })),
    );
    expect(new PriceChangeDetector().observed(turns)).toEqual([]);
    expect(new PriceChangeDetector().observed(turns.map((value) => ({ ...value, betweenTurns: false })))).toHaveLength(1);
  });
});
