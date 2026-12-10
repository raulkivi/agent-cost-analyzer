// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { InsightsDataset } from "@agent-cost-analyzer/domain";
import { getApiTransport } from "./current-transport.js";
import type { ApiTransport } from "./transport.js";

export interface InsightsQuery {
  since?: string;
  until?: string;
  limit?: number; // per provider
}

// Unset / empty filters are dropped by the transport. `signal` cancels the load.
// Over the installed transport unless a client passes its own (api-client.ts).
export function fetchInsights(query: InsightsQuery, signal?: AbortSignal, transport: ApiTransport = getApiTransport()): Promise<InsightsDataset> {
  return transport.call<InsightsDataset>("getInsights", query, signal);
}
