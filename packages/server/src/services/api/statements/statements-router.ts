// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { StatementAnswer } from "@agent-cost-analyzer/domain";
import { StatementAlreadyIssuedError } from "../../../data-sources/statements/file-statement-store.js";
import {
  AlreadyIssuedError,
  PeriodNotEndedError,
  UnknownStatementPeriodError,
  UnknownStatementProjectError,
  type StatementQueries,
  type StatementRequest,
} from "../../billing/statement-service.js";
import { BadRequestError, ConflictError, NotFoundError } from "../api-errors.js";
import { providerFailure } from "../api-failures.js";
import type { ApiQuery } from "../api-query.js";

// Phase 15 step 15.11: billing statements (the standalone app; the extension
// gets them with step 15.14).
export const STATEMENTS_UNAVAILABLE_MESSAGE = "Billing statements are not available in this product.";

// The statements feature (Ledger v2 task 6.1b). ApiService builds this router
// only when it has statements, and answers 404 otherwise.
export class StatementsRouter {
  constructor(private readonly statements: StatementQueries) {}

  // Step 15.11 (plan §8.5): a project's statement for a period, the draft or
  // the frozen copy with the re-run's diff.
  async getStatement(query: ApiQuery = {}): Promise<StatementAnswer> {
    const request = statementRequestOf(query);
    const answer = await this.statementCall(() => this.statements.get(request));
    if (answer === null) throw new NotFoundError(`Unknown project id "${request.projectId}"`);
    return answer;
  }

  // Step 15.11 (plan §8.5, D15): freezes the draft; writes a file.
  async issueStatement(projectId: unknown, period: unknown): Promise<StatementAnswer> {
    const request = statementRequestOf({ projectId, period });
    return this.statementCall(() => this.statements.issue(request));
  }

  private async statementCall<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (error) {
      if (error instanceof UnknownStatementPeriodError) throw new BadRequestError(error.message);
      if (error instanceof UnknownStatementProjectError) throw new NotFoundError(error.message);
      if (error instanceof PeriodNotEndedError || error instanceof AlreadyIssuedError || error instanceof StatementAlreadyIssuedError) throw new ConflictError(error.message);
      throw providerFailure("statement", error);
    }
  }
}

// Step 15.11: GET /api/statements?projectId&period&provider&limit.
function statementRequestOf(query: Readonly<Record<string, unknown>>): StatementRequest {
  const text = (value: unknown) => (typeof value === "string" && value.length > 0 ? value : undefined);
  const projectId = text(query.projectId);
  const period = text(query.period);
  if (projectId === undefined) throw new BadRequestError("projectId is required.");
  if (period === undefined) throw new BadRequestError("period is required: a month as YYYY-MM or a range as YYYY-MM-DD..YYYY-MM-DD.");
  const provider = text(query.provider);
  const limit = text(query.limit);
  if (limit !== undefined && !/^\d+$/.test(limit)) throw new BadRequestError("limit must be a whole number.");
  return { projectId, period, ...(provider !== undefined ? { providerId: provider } : {}), ...(limit !== undefined ? { limit: Number(limit) } : {}) };
}
