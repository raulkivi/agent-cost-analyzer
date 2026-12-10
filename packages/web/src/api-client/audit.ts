// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { AuditRollup, SessionAudit } from "@agent-cost-analyzer/domain";
import { getApiTransport } from "./current-transport.js";
import type { ApiTransport } from "./transport.js";

export interface RollupQuery {
  since?: string;
  until?: string;
  limit?: number;
}

// Over the installed transport unless a client passes its own (api-client.ts).
export function fetchSessionAudit(
  sessionId: string,
  signal?: AbortSignal,
  transport: ApiTransport = getApiTransport(),
): Promise<SessionAudit> {
  return transport.call<SessionAudit>("getSessionAudit", { sessionId }, signal);
}

// Unset / empty filters are dropped by the transport. `signal` cancels the load.
export function fetchAuditRollup(
  query: RollupQuery,
  signal?: AbortSignal,
  transport: ApiTransport = getApiTransport(),
): Promise<AuditRollup> {
  return transport.call<AuditRollup>("getAuditRollup", query, signal);
}
