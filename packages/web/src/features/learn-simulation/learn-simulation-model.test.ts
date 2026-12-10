// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { profiles } from "../../test-support/learn-simulation-expectations.js";
import { comparisonModelIds, resolveSimulationModel, simulatedModelIdsOf, simulationProfileOf } from "./learn-simulation-model.js";

describe("simulatedModelIdsOf", () => {
  it("lists the models a profile simulates, not the ones it only lists", () => {
    const withGap = [{ ...profiles[0]!, models: [...profiles[0]!.models, { modelId: "kimi-k3", displayName: "kimi-k3", simulated: false, reason: "No docs" }] }, profiles[1]!];

    expect([...simulatedModelIdsOf(withGap)]).toEqual(["claude-sonnet-5.5", "claude-opus-5.5", "gpt-6.1-sol"]);
  });
});

describe("resolveSimulationModel", () => {
  const sessions = [{ model: "gpt-6.1-sol" }, { model: "gpt-6.1-sol" }, { model: "claude-sonnet-5.5" }];

  it("is nothing while simulation is off or the profiles have not loaded", () => {
    expect(resolveSimulationModel({ enabled: false, profiles, picked: null, sessions })).toBeUndefined();
    expect(resolveSimulationModel({ enabled: true, profiles: [], picked: null, sessions })).toBeUndefined();
  });

  it("is the person's pick when a profile simulates it", () => {
    expect(resolveSimulationModel({ enabled: true, profiles, picked: "claude-opus-5.5", sessions })).toBe("claude-opus-5.5");
  });

  it("is the default (D3) with no pick, or one that is not simulated", () => {
    expect(resolveSimulationModel({ enabled: true, profiles, picked: null, sessions })).toBe("gpt-6.1-sol");
    expect(resolveSimulationModel({ enabled: true, profiles, picked: "gone", sessions })).toBe("gpt-6.1-sol");
  });
});

describe("simulationProfileOf", () => {
  it("is the profile that has the model", () => {
    expect(simulationProfileOf(profiles, "gpt-6.1-sol")?.vendorId).toBe("openai");
    expect(simulationProfileOf(profiles, undefined)).toBeUndefined();
    expect(simulationProfileOf(profiles, "nope")).toBeUndefined();
  });
});

describe("comparisonModelIds", () => {
  it("is nothing without added models, so the server's own default applies", () => {
    expect(comparisonModelIds(profiles, [])).toBeUndefined();
  });

  it("is each vendor's simulated default model, then the added ones", () => {
    expect(comparisonModelIds(profiles, ["claude-opus-5.5"])).toEqual(["claude-sonnet-5.5", "gpt-6.1-sol", "claude-opus-5.5"]);
  });
});
