// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { AuditRollup, AuditedToolCall, SessionAudit } from "@agent-cost-analyzer/domain";
import type { SessionRangeFilter, ToolCallFilter } from "../../tool-audit/audit-query-service.js";
import { parseSessionRangeQuery, parseToolCallFilterQuery } from "../../tool-audit/audit-query-params.js";
import { BadRequestError, NotFoundError } from "../api-errors.js";
import { providerFailure } from "../api-failures.js";
import type { ApiQuery } from "../api-query.js";

export interface ApiAuditQueries {
  getSessionAudit(sessionId: string, providerId?: string): Promise<SessionAudit | null>;
  listToolCalls(
    sessionId: string,
    filter: ToolCallFilter,
    providerId?: string,
  ): Promise<{ total: number; calls: AuditedToolCall[] } | null>;
  getRollup(filter: SessionRangeFilter): Promise<AuditRollup>;
}

// The tool-call audit feature (Ledger v2 task 6.1b; Phase 9.10,
// docs/plans/tool-call-audit.md) through the same AuditQueryService the MCP
// server uses. An optional ?provider= audits a provider other than the UI's
// active one.
export class AuditRouter {
  constructor(private readonly auditQueries: ApiAuditQueries) {}

  async getSessionAudit(sessionId: string, query: ApiQuery = {}): Promise<SessionAudit> {
    let audit: SessionAudit | null;
    try {
      audit = await this.auditQueries.getSessionAudit(sessionId, providerParam(query));
    } catch (error) {
      throw providerFailure(`audit for session "${sessionId}"`, error);
    }
    if (!audit) {
      throw new NotFoundError(`Unknown session id "${sessionId}"`);
    }
    return audit;
  }

  async listToolCalls(
    sessionId: string,
    query: ApiQuery = {},
  ): Promise<{ total: number; calls: AuditedToolCall[] }> {
    const filter = parseToolCallFilterQuery(query);
    if (!filter.ok) {
      throw new BadRequestError(filter.error);
    }
    let result: { total: number; calls: AuditedToolCall[] } | null;
    try {
      result = await this.auditQueries.listToolCalls(sessionId, filter.value, providerParam(query));
    } catch (error) {
      throw providerFailure(`tool calls for session "${sessionId}"`, error);
    }
    if (!result) {
      throw new NotFoundError(`Unknown session id "${sessionId}"`);
    }
    return result;
  }

  async getAuditRollup(query: ApiQuery = {}): Promise<AuditRollup> {
    const range = parseSessionRangeQuery(query);
    if (!range.ok) {
      throw new BadRequestError(range.error);
    }
    try {
      return await this.auditQueries.getRollup(range.value);
    } catch (error) {
      throw providerFailure("audit rollup", error);
    }
  }
}

function providerParam(query: ApiQuery): string | undefined {
  return typeof query.provider === "string" && query.provider.length > 0 ? query.provider : undefined;
}
