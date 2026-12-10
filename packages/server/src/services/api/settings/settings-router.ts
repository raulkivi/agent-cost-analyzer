// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ConfigStatus } from "@agent-cost-analyzer/domain";
import type { AppSettingsStore } from "../../../data-sources/log-providers/app-settings.js";
import type { ProjectCatalog } from "../../cost-attribution/project-catalog.js";
import { buildProjectsFileWarning } from "../../cost-attribution/projects-file-warning.js";
import { BadRequestError } from "../api-errors.js";

// Checks the editor's settings against the given retention threshold
// (undefined: the check's own default).
export type ConfigStatusCheck = (minRetainedSessionLogsThreshold: number | undefined) => ConfigStatus;

export interface SettingsRouterDeps {
  settings: Pick<AppSettingsStore, "readMinRetainedSessionLogsThreshold" | "writeMinRetainedSessionLogsThreshold">;
  checkConfig: ConfigStatusCheck;
  // Only to warn about a bad projects file; absent in a product without projects.
  projects?: Pick<ProjectCatalog, "load">;
}

// The settings feature (Ledger v2 task 6.1b): the config status and the
// retention threshold. It reads the projects file through the catalog, not
// through the projects router.
export class SettingsRouter {
  constructor(private readonly deps: SettingsRouterDeps) {}

  async getConfigStatus(): Promise<ConfigStatus> {
    const status = this.deps.checkConfig(this.deps.settings.readMinRetainedSessionLogsThreshold());
    const projectsWarning = this.deps.projects ? buildProjectsFileWarning(this.deps.projects.load()) : null;
    return projectsWarning ? { ...status, warnings: [...status.warnings, projectsWarning] } : status;
  }

  async setRetentionThreshold(value: unknown): Promise<ConfigStatus> {
    if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
      throw new BadRequestError('Request body must include a positive integer "value".');
    }
    this.deps.settings.writeMinRetainedSessionLogsThreshold(value);
    return this.getConfigStatus();
  }
}
