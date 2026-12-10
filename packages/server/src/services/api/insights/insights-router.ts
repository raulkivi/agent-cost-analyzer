// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { InsightsDataset } from "@agent-cost-analyzer/domain";
import type { SessionRangeFilter } from "../../tool-audit/audit-query-service.js";
import { parseSessionRangeQuery } from "../../tool-audit/audit-query-params.js";
import { BadRequestError } from "../api-errors.js";
import { providerFailure } from "../api-failures.js";
import type { ApiQuery } from "../api-query.js";

export interface ApiInsights {
  getDataset(filter: SessionRangeFilter): Promise<InsightsDataset>;
}

// The insights dashboard feature (Ledger v2 task 6.1b; Phase 9.11,
// docs/plans/insights-dashboard.md): one flat, redacted dataset across every
// registered provider (not just the active one) plus findings. `limit` is per
// provider.
export class InsightsRouter {
  constructor(private readonly insights: ApiInsights) {}

  async getInsights(query: ApiQuery = {}): Promise<InsightsDataset> {
    const range = parseSessionRangeQuery(query);
    if (!range.ok) {
      throw new BadRequestError(range.error);
    }
    try {
      return await this.insights.getDataset(range.value);
    } catch (error) {
      throw providerFailure("insights", error);
    }
  }
}
