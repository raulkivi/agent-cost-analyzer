// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Session, SessionAudit } from "@agent-cost-analyzer/domain";
import { fetchSessionAudit } from "./audit.js";
import { getApiTransport } from "./current-transport.js";
import { fetchSession } from "./sessions.js";
import type { ApiTransport } from "./transport.js";
import { fetchScenario } from "./vendor-simulation.js";

// The typed calls that features and shared hooks depend on, instead of the
// api-client functions' module-level transport (architecture-plan.md,
// dependency inversion). Each concern names its own small interface, so a
// hook asks only for the calls it makes (interface segregation). Each
// phase 3 extraction adds its feature's interface and widens ApiClient.

// The open session or scenario that a route names (state/use-route-session.ts).
export interface SessionApi {
  getSession(id: string): Promise<Session>;
  // A Learn scenario replayed on a vendor's model; without one, the server's default.
  getScenario(id: string, modelId?: string): Promise<Session>;
}

// The tool-call audit of one session (features/session-tool-audit).
export interface AuditApi {
  getSessionAudit(sessionId: string, signal?: AbortSignal): Promise<SessionAudit>;
}

export type ApiClient = SessionApi & AuditApi;

// The client over one transport: the in-memory one in feature tests.
export function createApiClient(transport: ApiTransport): ApiClient {
  return clientOver(() => transport);
}

// The client over whichever transport main.tsx (or a test) installed with
// setApiTransport, read at the time of each call. It is the default the
// shell provides (api-context.tsx), so the app and the tests that fake
// fetch run on the same transport as the api-client functions.
export const currentApiClient: ApiClient = clientOver(getApiTransport);

function clientOver(transport: () => ApiTransport): ApiClient {
  return {
    getSession: (id) => fetchSession(id, transport()),
    getScenario: (id, modelId) => fetchScenario(id, modelId, transport()),
    getSessionAudit: (sessionId, signal) => fetchSessionAudit(sessionId, signal, transport()),
  };
}
