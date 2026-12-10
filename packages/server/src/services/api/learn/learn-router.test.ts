// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { Session, VendorComparison, VendorProfileSummary } from "@agent-cost-analyzer/domain";
import { ScenarioNotFoundError, UnknownModelError } from "../../learn-simulation/learn-simulation-service.js";
import { BadRequestError, InternalError, NotFoundError } from "../api-errors.js";
import { LearnRouter, type ApiLearnSimulation } from "./learn-router.js";

// Ledger v2 task 6.1b: the learn router against fake collaborators only, a
// scenario catalog and a simulator. No ApiService, no transport.

const scenario = { id: "s1", turns: [] } as unknown as Session;
const comparison = { scenarioId: "s1" } as unknown as VendorComparison;
const profiles = [{ id: "p" }] as unknown as VendorProfileSummary[];

function simulation(overrides: Partial<ApiLearnSimulation> = {}): ApiLearnSimulation {
  return {
    getScenario: () => scenario,
    compareScenario: () => comparison,
    listVendorProfiles: () => profiles,
    ...overrides,
  };
}

function routerOf(learnSimulation: ApiLearnSimulation = simulation()): LearnRouter {
  return new LearnRouter({
    learnScenarios: { list: () => [scenario], get: (id) => (id === "s1" ? scenario : undefined) },
    learnSimulation,
  });
}

describe("LearnRouter", () => {
  it("lists and looks up catalog scenarios, 404 for an unknown id", async () => {
    const router = routerOf();
    expect(await router.listLearnScenarios()).toEqual([scenario]);
    expect(await router.getLearnScenario("s1")).toBe(scenario);
    await expect(router.getLearnScenario("nope")).rejects.toEqual(new NotFoundError('Unknown learn scenario id "nope"'));
  });

  it("passes the model id and model ids through to the simulator", async () => {
    const seen: unknown[] = [];
    const router = routerOf(
      simulation({
        getScenario: (id, modelId) => (seen.push([id, modelId]), scenario),
        compareScenario: (id, modelIds) => (seen.push([id, modelIds]), comparison),
      }),
    );
    expect(await router.getScenario("s1", "m")).toBe(scenario);
    expect(await router.compareScenario("s1", ["a", "b"])).toBe(comparison);
    expect(await router.getScenario("s1")).toBe(scenario);
    expect(seen).toEqual([["s1", "m"], ["s1", ["a", "b"]], ["s1", undefined]]);
    expect(await router.listVendorProfiles()).toBe(profiles);
  });

  it("rejects a non-string model id and non-string-array model ids with 400", async () => {
    const router = routerOf();
    await expect(router.getScenario("s1", 5)).rejects.toEqual(new BadRequestError('"modelId" must be a string.'));
    await expect(router.compareScenario("s1", "a")).rejects.toEqual(new BadRequestError('"modelIds" must be an array of strings.'));
    await expect(router.compareScenario("s1", ["a", 1])).rejects.toBeInstanceOf(BadRequestError);
  });

  it("maps the simulator's typed failures and wraps anything else as internal", async () => {
    const failWith = (error: Error) =>
      routerOf(simulation({ getScenario: () => { throw error; }, listVendorProfiles: () => { throw error; } }));
    await expect(failWith(new ScenarioNotFoundError("x")).getScenario("x")).rejects.toBeInstanceOf(NotFoundError);
    await expect(failWith(new UnknownModelError("bad model")).getScenario("s1", "m")).rejects.toEqual(
      new BadRequestError("bad model"),
    );
    const internal = failWith(new Error("boom")).listVendorProfiles();
    await expect(internal).rejects.toBeInstanceOf(InternalError);
    await expect(internal).rejects.toThrow("Failed to load the simulated scenario: boom");
  });
});
