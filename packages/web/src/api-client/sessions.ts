// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Session, TurnInspectorDetail } from "@agent-cost-analyzer/domain";
import { getApiTransport } from "./current-transport.js";
import type { ApiTransport } from "./transport.js";

export function fetchSessions(): Promise<Session[]> {
  return getApiTransport().call<Session[]>("listSessions");
}

// Over the installed transport unless a client passes its own (api-client.ts).
export function fetchSession(id: string, transport: ApiTransport = getApiTransport()): Promise<Session> {
  return transport.call<Session>("getSession", { id });
}

// The standalone server's raw-text route, useful on its own (e.g. opened
// directly by the browser for a raw view). The in-app inspector goes through
// fetchSystemPromptText so it also works over the webview transport.
export function systemPromptTextUrl(id: string): string {
  return `/api/sessions/${id}/system-prompt`;
}

export function fetchSystemPromptText(id: string, transport: ApiTransport = getApiTransport()): Promise<string> {
  return transport.call<string>("getSystemPromptText", { id });
}

export function fetchTurnInspectorDetail(
  sessionId: string,
  turnIndex: number,
  signal?: AbortSignal,
  transport: ApiTransport = getApiTransport(),
): Promise<TurnInspectorDetail> {
  return transport.call<TurnInspectorDetail>("getTurnDetail", { sessionId, turnIndex }, signal);
}
