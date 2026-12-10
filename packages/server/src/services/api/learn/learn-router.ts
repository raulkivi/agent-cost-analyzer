// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Session, VendorComparison, VendorProfileSummary } from "@agent-cost-analyzer/domain";
import type { LearnScenarioCatalog } from "../../learn-simulation/learn-scenario-catalog.js";
import { ScenarioNotFoundError, UnknownModelError } from "../../learn-simulation/learn-simulation-service.js";
import { BadRequestError, NotFoundError } from "../api-errors.js";
import { loadFailure } from "../api-failures.js";

// The simulator slice the router needs (ISP); it throws
// ScenarioNotFoundError / UnknownModelError, mapped to 404 / 400 below.
export interface ApiLearnSimulation {
  getScenario(id: string, modelId?: string): Session;
  compareScenario(id: string, modelIds?: string[]): VendorComparison;
  listVendorProfiles(): VendorProfileSummary[];
}

export interface LearnRouterDeps {
  learnScenarios: LearnScenarioCatalog;
  learnSimulation: ApiLearnSimulation;
}

// The learn feature (Ledger v2 task 6.1b): the scenario catalog, a scenario
// simulated on a model, the vendor comparison and the vendor profiles.
export class LearnRouter {
  constructor(private readonly deps: LearnRouterDeps) {}

  async listLearnScenarios(): Promise<Session[]> {
    return this.deps.learnScenarios.list();
  }

  async getLearnScenario(id: string): Promise<Session> {
    const scenario = this.deps.learnScenarios.get(id);
    if (!scenario) {
      throw new NotFoundError(`Unknown learn scenario id "${id}"`);
    }
    return scenario;
  }

  async getScenario(id: string, modelId?: unknown): Promise<Session> {
    const model = optionalModelId(modelId);
    return simulate(() => this.deps.learnSimulation.getScenario(id, model));
  }

  async compareScenario(id: string, modelIds?: unknown): Promise<VendorComparison> {
    const models = optionalModelIds(modelIds);
    return simulate(() => this.deps.learnSimulation.compareScenario(id, models));
  }

  async listVendorProfiles(): Promise<VendorProfileSummary[]> {
    return simulate(() => this.deps.learnSimulation.listVendorProfiles());
  }
}

function optionalModelId(raw: unknown): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== "string") throw new BadRequestError('"modelId" must be a string.');
  return raw;
}

function optionalModelIds(raw: unknown): string[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.some((id) => typeof id !== "string")) {
    throw new BadRequestError('"modelIds" must be an array of strings.');
  }
  return raw as string[];
}

// Maps the simulator's typed failures to the API's; anything else stays internal.
function simulate<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof ScenarioNotFoundError) throw new NotFoundError(error.message);
    if (error instanceof UnknownModelError) throw new BadRequestError(error.message);
    throw loadFailure("the simulated scenario", error);
  }
}
