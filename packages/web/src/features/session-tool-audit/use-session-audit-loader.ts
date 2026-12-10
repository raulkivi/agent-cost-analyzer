// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useCallback } from "react";
import type { SessionAudit } from "@agent-cost-analyzer/domain";
import { useApiClient } from "../../api-client/api-context.js";
import type { AuditApi } from "../../api-client/api-client.js";

// The panel's load function over the provided client. Its identity is the
// client's, because the panel reloads whenever the function changes.
export function useSessionAuditLoader(): (sessionId: string) => Promise<SessionAudit> {
  const api: AuditApi = useApiClient();
  return useCallback((sessionId) => api.getSessionAudit(sessionId), [api]);
}
