// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useCallback } from "react";
import type { AuditRollup } from "@agent-cost-analyzer/domain";
import { useApiClient } from "../../api-client/api-context.js";
import type { AuditRollupApi } from "../../api-client/api-client.js";
import type { RollupQuery } from "../../api-client/audit.js";

// The panel's load function over the provided client. Its identity is the
// client's, because the panel reloads whenever the function changes.
export function useRollupLoader(): (query: RollupQuery, signal: AbortSignal) => Promise<AuditRollup> {
  const api: AuditRollupApi = useApiClient();
  return useCallback((query, signal) => api.getAuditRollup(query, signal), [api]);
}
