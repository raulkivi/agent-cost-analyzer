// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ConfigStatus } from "@agent-cost-analyzer/domain";
import { getApiTransport } from "./current-transport.js";
import type { ApiTransport } from "./transport.js";

// Over the installed transport unless a client passes its own (api-client.ts).
export function fetchConfigStatus(transport: ApiTransport = getApiTransport()): Promise<ConfigStatus> {
  return transport.call<ConfigStatus>("getConfigStatus");
}

export function updateRetentionThreshold(value: number, transport: ApiTransport = getApiTransport()): Promise<ConfigStatus> {
  return transport.call<ConfigStatus>("setRetentionThreshold", { value });
}
