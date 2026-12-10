// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Task 3.8b: the Learn vendor simulation baseline (baselines/learn-simulation
// .baseline.test.tsx, written before the extraction) run against the feature
// folder alone, with the session turns feature's slots as the shell composes
// them, over an in-memory transport and route (no App, no fetch). The
// expectations are the App baseline's own.
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ViewStateStorage } from "../../state/view-state-storage.js";
import { memoryViewStateStorage } from "../../state/view-state-storage.js";
import { renderFeature } from "../../test-support/feature-harness.js";
import {
  addModelInVendorsTab,
  comparison,
  expectNoSimulation,
  expectPickerBar,
  expectSimulationNote,
  expectSourcesFooter,
  expectVendorDifferences,
  expectVendorsTab,
  pickModel,
  profiles,
  scenarioSummary,
  simulatedScenario,
} from "../../test-support/learn-simulation-expectations.js";
import { LearnSimulationInTurns } from "../../test-support/learn-simulation-shell.js";

function openScenario({ enabled = true, storage = memoryViewStateStorage() }: { enabled?: boolean; storage?: ViewStateStorage } = {}) {
  return renderFeature(() => <LearnSimulationInTurns scenarios={[scenarioSummary]} profiles={enabled ? profiles : []} enabled={enabled} storage={storage} />, {
    hash: "#/learn/scenario/cache-basics",
    scenarios: [scenarioSummary],
    answers: {
      getScenario: (params: unknown) => simulatedScenario((params as { modelId?: string }).modelId ?? "claude-sonnet-5.5"),
      compareScenario: comparison,
    },
  });
}

const callsTo = (calls: { method: string; params: unknown }[], method: string) => calls.filter((call) => call.method === method).map((call) => call.params);

describe("feature baseline: Learn vendor simulation, alone over an in-memory transport and route", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("A feature test must not reach fetch")));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the picker with the default model and the assumptions, the cache column and note", async () => {
    openScenario();

    await expectPickerBar();
    await expectSimulationNote();
  });

  it("shows the sources of the picked vendor under the table", async () => {
    openScenario();
    await expectPickerBar();
    await expectSimulationNote();

    expectSourcesFooter();
  });

  it("re-simulates the open scenario on the picked model", async () => {
    const { user, transport } = openScenario();
    await expectSimulationNote();

    await pickModel(user, "gpt-6.1-sol");

    await expectSimulationNote("gpt-6.1-sol");
    expect(callsTo(transport.calls, "getScenario").at(-1)).toEqual({ id: "cache-basics", modelId: "gpt-6.1-sol" });
  });

  it("remembers the picked model between visits", async () => {
    const storage = memoryViewStateStorage();
    const first = openScenario({ storage });
    await pickModel(first.user, "gpt-6.1-sol");
    await expectSimulationNote("gpt-6.1-sol");
    expect(storage.get("learnSimulationModel")).toBe("gpt-6.1-sol");
    first.unmount();

    openScenario({ storage });

    expect(await screen.findByLabelText("Simulate on")).toHaveValue("gpt-6.1-sol");
    await expectSimulationNote("gpt-6.1-sol");
  });

  it("falls back to the default model when the stored one is not simulated", async () => {
    const storage = memoryViewStateStorage();
    storage.set("learnSimulationModel", "gone-model");

    openScenario({ storage });

    expect(await screen.findByLabelText("Simulate on")).toHaveValue("claude-sonnet-5.5");
  });

  it("shows How vendors differ for a turn with a cache event", async () => {
    openScenario();

    await expectVendorDifferences();
  });

  it("has a Vendors tab with the sortable comparison, and adding a model refetches it with the models, kept between visits", async () => {
    const storage = memoryViewStateStorage();
    const { user, transport } = openScenario({ storage });
    await expectSimulationNote();
    await expectVendorsTab(user);
    expect(callsTo(transport.calls, "compareScenario").length).toBeGreaterThan(0);

    await addModelInVendorsTab(user, "claude-opus-5.5");

    await waitFor(() => expect(callsTo(transport.calls, "compareScenario").at(-1)).toEqual({ id: "cache-basics", modelIds: ["claude-sonnet-5.5", "gpt-6.1-sol", "claude-opus-5.5"] }));
    expect(storage.get("learnVendorsExtraModels")).toEqual(["claude-opus-5.5"]);
  });

  it("shows no picker, sources or comparison request when the product has no vendor simulation", async () => {
    const { transport } = openScenario({ enabled: false });
    await screen.findByRole("heading", { name: "Cache Basics" });

    expectNoSimulation();
    expect(callsTo(transport.calls, "compareScenario")).toEqual([]);
    expect(callsTo(transport.calls, "getScenario")).toEqual([]);
  });
});
