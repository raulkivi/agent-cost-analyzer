// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { CostEstimate } from "@agent-cost-analyzer/domain";
import { parseEstimateQuery, type EstimateQueries } from "../../billing/estimate-service.js";
import { BadRequestError, NotFoundError } from "../api-errors.js";
import { providerFailure } from "../api-failures.js";
import type { ApiQuery } from "../api-query.js";

// Phase 15 step 15.12: estimates (the standalone app; the extension with 15.14).
export const ESTIMATES_UNAVAILABLE_MESSAGE = "Estimates are not available in this product.";

// The estimates feature (Ledger v2 task 6.1b). ApiService builds this router
// only when it has an estimator, and answers 404 otherwise.
export class EstimatesRouter {
  constructor(private readonly estimates: EstimateQueries) {}

  // Step 15.12 (plan §8.6): GET /api/estimates, as MCP estimate_cost.
  async getCostEstimate(query: ApiQuery = {}): Promise<CostEstimate> {
    const parsed = parseEstimateQuery(query);
    if (!parsed.ok) throw new BadRequestError(parsed.error);
    let estimate: CostEstimate | null;
    try {
      estimate = await this.estimates.estimate(parsed.value);
    } catch (error) {
      throw providerFailure("estimate", error);
    }
    if (estimate === null) throw new NotFoundError(`Unknown project id "${"projectId" in parsed.value ? parsed.value.projectId : ""}"`);
    return estimate;
  }
}
