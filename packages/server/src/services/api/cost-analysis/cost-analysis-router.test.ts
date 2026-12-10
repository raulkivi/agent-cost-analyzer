// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { CostComparison, CostSeries, CostVariance, PriceChangeList, ProjectCost } from "@agent-cost-analyzer/domain";
import { UnknownLogProviderIdError } from "../../../data-sources/log-providers/registry.js";
import { BadRequestError, InternalError, NotFoundError } from "../api-errors.js";
import { COST_ANALYSIS_UNAVAILABLE_MESSAGE, CostAnalysisRouter, type ApiCostAnalysis } from "./cost-analysis-router.js";

// Ledger v2 task 6.1b: the cost-analysis router against a fake analysis
// service only. The 404 for a product without one is ApiService's
// requireFeature.

const series = { buckets: [] } as unknown as CostSeries;
const comparison = { rows: [] } as unknown as CostComparison;
const projectCost = { total: 1 } as unknown as ProjectCost;
const variance = { effects: [] } as unknown as CostVariance;
const changes = { changes: [] } as unknown as PriceChangeList;

function fake(overrides: Partial<ApiCostAnalysis> = {}): ApiCostAnalysis {
  return {
    getTimeSeries: async () => series,
    compare: async () => comparison,
    getProjectCost: async () => projectCost,
    explainChange: async () => variance,
    getPriceChanges: async () => changes,
    ...overrides,
  };
}

const boom = async (): Promise<never> => {
  throw new Error("disk");
};
const unknownProvider = async (): Promise<never> => {
  throw new UnknownLogProviderIdError("nope");
};

const compareQuery = { groupBy: "project", ids: "a,b", since: "2026-01-01", until: "2026-01-31" };
const varianceQuery = { groupBy: "project", id: "a", periodA: "2026-01", periodB: "2026-02" };

describe("CostAnalysisRouter", () => {
  it("returns the time series for the parsed request", async () => {
    const seen: unknown[] = [];
    const router = new CostAnalysisRouter(fake({ getTimeSeries: async (r) => (seen.push(r), series) }));
    expect(await router.getCostTimeSeries({ bucket: "week", provider: "p" })).toBe(series);
    expect(seen[0]).toMatchObject({ bucket: "week", providerId: "p" });
    expect(await router.getCostTimeSeries()).toBe(series);
  });

  it("returns the comparison, the variance and the price changes", async () => {
    const router = new CostAnalysisRouter(fake());
    expect(await router.getCostComparison(compareQuery)).toBe(comparison);
    expect(await router.getCostVariance(varianceQuery)).toBe(variance);
    expect(await router.getPriceChanges({ kind: "observed" })).toBe(changes);
  });

  it("returns the project cost and answers 404 naming an unknown project", async () => {
    expect(await new CostAnalysisRouter(fake()).getProjectCost({ projectId: "p1" })).toBe(projectCost);
    const router = new CostAnalysisRouter(fake({ getProjectCost: async () => null }));
    const error = await router.getProjectCost({ projectId: "ghost" }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NotFoundError);
    expect((error as Error).message).toBe('Unknown project id "ghost"');
  });

  it("answers 400 for a bad query without calling the service", async () => {
    let calls = 0;
    const count = async () => (calls++, undefined as never);
    const router = new CostAnalysisRouter(fake({ getTimeSeries: count, compare: count, getProjectCost: count, explainChange: count, getPriceChanges: count }));
    await expect(router.getCostTimeSeries({ bucket: "century" })).rejects.toBeInstanceOf(BadRequestError);
    await expect(router.getCostComparison({})).rejects.toBeInstanceOf(BadRequestError);
    await expect(router.getProjectCost({})).rejects.toBeInstanceOf(BadRequestError);
    await expect(router.getCostVariance({})).rejects.toBeInstanceOf(BadRequestError);
    await expect(router.getPriceChanges({ since: "2026-02-01", until: "2026-01-01" })).rejects.toBeInstanceOf(BadRequestError);
    expect(calls).toBe(0);
  });

  it.each([
    ["getCostTimeSeries", {}, "cost time series", { getTimeSeries: boom }],
    ["getCostComparison", compareQuery, "cost comparison", { compare: boom }],
    ["getProjectCost", { projectId: "p1" }, "project cost", { getProjectCost: boom }],
    ["getCostVariance", varianceQuery, "cost variance", { explainChange: boom }],
    ["getPriceChanges", {}, "price changes", { getPriceChanges: boom }],
  ] as const)("words a %s source failure as a 500", async (method, query, what, failing) => {
    const router = new CostAnalysisRouter(fake(failing));
    const error = await router[method](query).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InternalError);
    expect((error as Error).message).toBe(`Failed to load ${what}: disk`);
  });

  it("answers 400 when a source names an unknown provider", async () => {
    const router = new CostAnalysisRouter(fake({ getTimeSeries: unknownProvider, getPriceChanges: unknownProvider }));
    await expect(router.getCostTimeSeries({})).rejects.toBeInstanceOf(BadRequestError);
    await expect(router.getPriceChanges({})).rejects.toBeInstanceOf(BadRequestError);
  });

  it("words the unavailable message", () => {
    expect(COST_ANALYSIS_UNAVAILABLE_MESSAGE).toBe("Cost analyses are not available in this product.");
  });
});
