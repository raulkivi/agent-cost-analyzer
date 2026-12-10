// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { LogProviderStatus } from "@agent-cost-analyzer/domain";
import { UnknownLogProviderIdError } from "../../../data-sources/log-providers/registry.js";
import { BadRequestError } from "../api-errors.js";

// The two registry methods this feature needs (ISP).
export interface LogProviderSwitch {
  setActive(providerId: string): void;
  getStatus(): Promise<LogProviderStatus>;
}

// The log-providers feature (Ledger v2 task 6.1b): which providers exist and
// which one is active. Behind GET /api/log-providers and PUT /api/log-providers/active,
// and the webview RPC methods of the same purpose.
export class LogProvidersRouter {
  constructor(private readonly registry: LogProviderSwitch) {}

  async getLogProviderStatus(): Promise<LogProviderStatus> {
    return this.registry.getStatus();
  }

  async setActiveLogProvider(id: unknown): Promise<LogProviderStatus> {
    if (typeof id !== "string" || id.length === 0) {
      throw new BadRequestError('Request body must include a string "id".');
    }
    try {
      this.registry.setActive(id);
    } catch (error) {
      if (error instanceof UnknownLogProviderIdError) {
        throw new BadRequestError(error.message);
      }
      throw error;
    }
    return this.registry.getStatus();
  }
}
