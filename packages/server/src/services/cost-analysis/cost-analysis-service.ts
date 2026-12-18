// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import {
  comparisonPeriod,
  splitByModel,
  type CostComparison,
  type CostSeries,
  type CostVariance,
  type InsightsDataset,
  type PriceChangeList,
  type PriceBookEntry,
  type PricingMode,
  type ProjectCost,
} from "@agent-cost-analyzer/domain";
import type { DatasetOptions } from "../insights/insights-service.js";
import type { SessionRangeFilter } from "../tool-audit/audit-query-service.js";
import { buildCostComparison } from "./comparison-builder.js";
import { buildCostCube, type CostCube } from "./cost-cube.js";
import { restrictToDates } from "./cube-aggregation.js";
import { PriceChangeDetector } from "../pricing/price-change-detector.js";
import type { CostCompareRequest, CostSeriesRequest, CostVarianceRequest, PriceChangesRequest } from "./cost-query-params.js";
import { buildProjectCost } from "./project-cost-builder.js";
import { buildCostSeries } from "./time-series-builder.js";
import { buildCostVariance } from "./variance-analyzer.js";

// Phase 15 step 15.7 (docs/plans/cost-by-repository-and-project.md §9,
// §10.1.4): the cost analyses behind GET /api/cost/timeseries and
// /api/cost/compare and the MCP tools get_repository_cost, get_project_cost
// and compare_costs. Per request it reads one cost cube (the Insights
// dataset the Dashboard uses, priced in the asked mode) and hands it to the
// pure builders, so HTTP, MCP and the Dashboard read the same numbers.
//
// Sessions are selected by their start (`until`, `provider`, `limit` per
// provider); turns are then bucketed and filtered by their own UTC date. The
// cost analyses read with no lower bound on the session start (`periodCube`).

// The cube for a range of sessions, priced in a mode (DIP).
export interface CostCubeSource {
  getCube(range: SessionRangeFilter, pricing: PricingMode): Promise<CostCube>;
}

// The price book's versions, for the documented price-change markers.
export interface PriceVersionSource {
  list(query: Record<string, never>): { versions: PriceBookEntry[] };
}

// Project names from the projects file; undefined for an unknown id.
export interface ProjectDirectory {
  projectName(id: string): string | undefined;
}

export interface CostAnalysisDeps {
  cubes: CostCubeSource;
  priceVersions?: PriceVersionSource;
  projects?: ProjectDirectory;
  // Step 15.10: the clock for answers that read no sessions.
  now?: () => Date;
}

type ViewRequest = Omit<CostSeriesRequest, "groupBy" | "ids">;
export type RepositoryCostRequest = ViewRequest & { repository: string };
export type ProjectCostRequest = ViewRequest & { projectId: string; topSessions?: number };

// The narrow interface ApiService and the MCP tools use (ISP).
export interface CostAnalysisQueries {
  getTimeSeries(request: CostSeriesRequest): Promise<CostSeries>;
  getRepositoryCost(request: RepositoryCostRequest): Promise<CostSeries>;
  getProjectCost(request: ProjectCostRequest): Promise<ProjectCost | null>;
  compare(request: CostCompareRequest): Promise<CostComparison>;
  // Step 15.10 (plan §8.4, §6.4): explain_cost_change and get_price_changes.
  explainChange(request: CostVarianceRequest): Promise<CostVariance>;
  getPriceChanges(request: PriceChangesRequest): Promise<PriceChangeList>;
}

export interface DatasetReader {
  getDataset(filter: SessionRangeFilter, options?: DatasetOptions): Promise<InsightsDataset>;
}

export class DatasetCostCubeSource implements CostCubeSource {
  constructor(private readonly insights: DatasetReader) {}

  async getCube(range: SessionRangeFilter, pricing: PricingMode): Promise<CostCube> {
    return buildCostCube(await this.insights.getDataset(range, { pricing }));
  }
}

// Session cache §13: the dataset's cost projection (no tool-call audit, no
// findings), which holds every field the cube reads.
export function costProjectionOf(insights: DatasetReader): DatasetReader {
  return { getDataset: (filter, options) => insights.getDataset(filter, { ...options, projection: "cost" }) };
}

/** The cube source every cost answer uses: cost tools, cost API, statements, estimates. */
export function costCubeSourceOf(insights: DatasetReader): CostCubeSource {
  return new DatasetCostCubeSource(costProjectionOf(insights));
}

function rangeOf(request: { providerId?: string; limit?: number }, since?: string, until?: string): SessionRangeFilter {
  return {
    ...(request.providerId !== undefined ? { providerId: request.providerId } : {}),
    ...(request.limit !== undefined ? { limit: request.limit } : {}),
    ...(since !== undefined ? { since } : {}),
    ...(until !== undefined ? { until } : {}),
  };
}

// The request without the session-selection fields the builders don't read.
function withoutSelection<T extends { providerId?: string; limit?: number }>(request: T): Omit<T, "providerId" | "limit"> {
  const query: Partial<T> = { ...request };
  delete query.providerId;
  delete query.limit;
  return query as Omit<T, "providerId" | "limit">;
}

export class CostAnalysisService implements CostAnalysisQueries {
  constructor(private readonly deps: CostAnalysisDeps) {}

  async getTimeSeries(request: CostSeriesRequest): Promise<CostSeries> {
    const cube = await this.periodCube(request, request.since, request.until);
    return buildCostSeries(cube, withoutSelection(request), this.versions());
  }

  async getRepositoryCost(request: RepositoryCostRequest): Promise<CostSeries> {
    const { repository, ...view } = request;
    return this.getTimeSeries({ ...view, groupBy: "repository", ids: [repository] });
  }

  async getProjectCost(request: ProjectCostRequest): Promise<ProjectCost | null> {
    const projectName = this.deps.projects?.projectName(request.projectId);
    if (projectName === undefined) return null;
    const cube = await this.periodCube(request, request.since, request.until);
    const { projectId, topSessions, ...view } = request;
    return buildProjectCost(cube, { ...withoutSelection(view), projectId, projectName, ...(topSessions !== undefined ? { topSessions } : {}) }, this.versions());
  }

  async compare(request: CostCompareRequest): Promise<CostComparison> {
    const previous = comparisonPeriod(request.since, request.until, request.comparePeriod);
    const cube = await this.periodCube(request, previous.since, request.until);
    return buildCostComparison(cube, withoutSelection(request));
  }

  // Priced as of use: at today's prices every turn has one price, so
  // there would be no price effect to show.
  async explainChange(request: CostVarianceRequest): Promise<CostVariance> {
    const since = request.periodA.since < request.periodB.since ? request.periodA.since : request.periodB.since;
    const until = request.periodA.until > request.periodB.until ? request.periodA.until : request.periodB.until;
    const cube = await this.periodCube({ ...request, pricing: "as-of-use" }, since, until);
    return buildCostVariance(cube, { groupBy: request.groupBy, id: request.id, periodA: request.periodA, periodB: request.periodB, currency: request.currency }, this.versions());
  }

  // Documented changes need only the price book; observed ones read the
  // turns in the range (as of use), so their providers are listed.
  async getPriceChanges(request: PriceChangesRequest): Promise<PriceChangeList> {
    const filter = { since: request.since, until: request.until, channel: request.channel, model: request.model, kind: request.kind };
    const cube = request.kind === "documented" ? undefined : await this.periodCube({ ...request, pricing: "as-of-use" }, request.since, request.until);
    return {
      generatedAt: cube?.generatedAt ?? (this.deps.now ?? (() => new Date()))().toISOString(),
      ...(request.since ? { since: request.since } : {}),
      ...(request.until ? { until: request.until } : {}),
      providers: cube?.providers ?? [],
      // Step 10.19: per cost line's model, so a subagent run's gap is its own model's.
      changes: new PriceChangeDetector().list({ versions: this.versions(), turns: (cube?.rows ?? []).flatMap(splitByModel) }, filter),
    };
  }

  // A period holds every turn dated in it, whatever the start date of its
  // session: sessions are read with no lower bound on their start (`until`
  // still bounds it, and `limit` keeps the most recent per provider started by
  // then), and the rows are cut to the period by their own date. Price-change
  // markers and documented-price lookups keep using the period itself.
  private async periodCube(request: { providerId?: string; limit?: number; pricing: PricingMode }, since?: string, until?: string): Promise<CostCube> {
    return restrictToDates(await this.cube(request, undefined, until), since, until);
  }

  private async cube(request: { providerId?: string; limit?: number; pricing: PricingMode }, since?: string, until?: string): Promise<CostCube> {
    const cube = await this.deps.cubes.getCube(rangeOf(request, since, until), request.pricing);
    const projects = this.deps.projects;
    return projects ? { ...cube, projectName: (id) => projects.projectName(id) ?? cube.projectName(id) } : cube;
  }

  private versions(): PriceBookEntry[] {
    return this.deps.priceVersions?.list({}).versions ?? [];
  }
}
