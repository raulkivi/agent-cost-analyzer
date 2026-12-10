// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { SavingsReport } from "@agent-cost-analyzer/domain";
import { parseSavingsQuery } from "../../savings/savings-query-params.js";
import type { SavingsQueries } from "../../savings/savings-service.js";
import { InvalidSavingsWindowError } from "../../savings/savings-window.js";
import { BadRequestError } from "../api-errors.js";
import { providerFailure } from "../api-failures.js";
import type { ApiQuery } from "../api-query.js";

// Phase 16 SR12: the savings report. Optional like the replay: a product
// without a price book can't price a counterfactual and answers 404.
export const SAVINGS_REPORT_UNAVAILABLE_MESSAGE = "The savings report is not available in this product.";

// The savings feature (Ledger v2 task 6.1b). ApiService builds this router
// only when it has a savings service, and answers 404 otherwise.
export class SavingsRouter {
  constructor(private readonly savings: SavingsQueries) {}

  // Phase 16 SR12 (plan §5.3): GET /api/savings?since&until&provider&pricing&includeSimulated.
  // `signal` is the caller's cancellation (a disconnected client, the
  // webview's cancel): the report stops reading sessions and rejects with its
  // reason, which is passed on as it is, not worded as a failure.
  async getSavingsReport(query: ApiQuery = {}, signal?: AbortSignal): Promise<SavingsReport> {
    const parsed = parseSavingsQuery(query);
    if (!parsed.ok) throw new BadRequestError(parsed.error);
    const { since, until, providerId, pricing, includeSimulated } = parsed.value;
    try {
      return await this.savings.report(
        { ...(providerId !== undefined ? { providerId } : {}), ...(since !== undefined ? { since } : {}), ...(until !== undefined ? { until } : {}) },
        { ...(pricing !== undefined ? { pricing } : {}), includeSimulated },
        signal,
      );
    } catch (error) {
      if (signal?.aborted) throw error;
      if (error instanceof InvalidSavingsWindowError) throw new BadRequestError(error.message);
      throw providerFailure("savings report", error);
    }
  }
}
