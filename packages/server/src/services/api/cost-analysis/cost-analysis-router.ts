// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { CostComparison, CostSeries, CostVariance, PriceChangeList, ProjectCost } from "@agent-cost-analyzer/domain";
import type { CostAnalysisQueries } from "../../cost-analysis/cost-analysis-service.js";
import { parseCostCompareQuery, parseCostSeriesQuery, parseCostVarianceQuery, parsePriceChangesQuery, parseProjectCostQuery } from "../../cost-analysis/cost-query-params.js";
import { BadRequestError, NotFoundError } from "../api-errors.js";
import { providerFailure } from "../api-failures.js";
import type { ApiQuery } from "../api-query.js";

// Phase 15 step 15.7: cost over time and compare. Optional like the price
// book: the extension has none yet and answers 404.
export const COST_ANALYSIS_UNAVAILABLE_MESSAGE = "Cost analyses are not available in this product.";

export type ApiCostAnalysis = Pick<CostAnalysisQueries, "getTimeSeries" | "compare" | "explainChange" | "getPriceChanges" | "getProjectCost">;

// The cost-analysis feature (Ledger v2 task 6.1b). ApiService builds this
// router only when it has the analysis service, and answers 404 otherwise.
export class CostAnalysisRouter {
  constructor(private readonly analysis: ApiCostAnalysis) {}

  // Phase 15 step 15.7 (plan §10): GET /api/cost/timeseries and
  // /api/cost/compare, over the same builders as the MCP cost tools.
  async getCostTimeSeries(query: ApiQuery = {}): Promise<CostSeries> {
    const parsed = parseCostSeriesQuery(query);
    if (!parsed.ok) throw new BadRequestError(parsed.error);
    try {
      return await this.analysis.getTimeSeries(parsed.value);
    } catch (error) {
      throw providerFailure("cost time series", error);
    }
  }

  async getCostComparison(query: ApiQuery = {}): Promise<CostComparison> {
    const parsed = parseCostCompareQuery(query);
    if (!parsed.ok) throw new BadRequestError(parsed.error);
    try {
      return await this.analysis.compare(parsed.value);
    } catch (error) {
      throw providerFailure("cost comparison", error);
    }
  }

  // Step 15.10 (plan §11.4): the Project tab's breakdown, as get_project_cost.
  async getProjectCost(query: ApiQuery = {}): Promise<ProjectCost> {
    const parsed = parseProjectCostQuery(query);
    if (!parsed.ok) throw new BadRequestError(parsed.error);
    let cost: ProjectCost | null;
    try {
      cost = await this.analysis.getProjectCost(parsed.value);
    } catch (error) {
      throw providerFailure("project cost", error);
    }
    if (cost === null) throw new NotFoundError(`Unknown project id "${parsed.value.projectId}"`);
    return cost;
  }

  // Step 15.10 (plan §8.4, §10): usage, price and mix effects between two periods.
  async getCostVariance(query: ApiQuery = {}): Promise<CostVariance> {
    const parsed = parseCostVarianceQuery(query);
    if (!parsed.ok) throw new BadRequestError(parsed.error);
    try {
      return await this.analysis.explainChange(parsed.value);
    } catch (error) {
      throw providerFailure("cost variance", error);
    }
  }

  // Step 15.10 (plan §6.4): documented and observed price changes.
  async getPriceChanges(query: ApiQuery = {}): Promise<PriceChangeList> {
    const parsed = parsePriceChangesQuery(query);
    if (!parsed.ok) throw new BadRequestError(parsed.error);
    try {
      return await this.analysis.getPriceChanges(parsed.value);
    } catch (error) {
      throw providerFailure("price changes", error);
    }
  }
}
