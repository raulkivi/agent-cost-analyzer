// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Characterization of Learn's vendor simulation through the whole App,
// written before its extraction (Ledger v2 phase 3, task 3.8b: there was no
// phase 0 baseline for it): the picker bar, the picked model stored and
// restored, the Vendors tab, the vendor differences, the sources footer and
// the scenario comparison. It asserts visible content and the requests made,
// and reaches the views by user actions.
import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { memoryViewStateStorage } from "../state/view-state-storage.js";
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
} from "../test-support/learn-simulation-expectations.js";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes } from "./baseline-app.js";
import { dashboardProfile } from "./dashboard-profile.js";

const simulating = { ...dashboardProfile, features: { ...dashboardProfile.features, vendorSimulation: true } };

function routes() {
  return standaloneBaselineRoutes({
    "/api/learn/scenarios": [scenarioSummary],
    "/api/vendors": profiles,
    "/api/learn/scenarios/cache-basics/simulation": (path: string) => simulatedScenario(new URL(path, "http://x").searchParams.get("model") ?? "claude-sonnet-5.5"),
    "/api/learn/scenarios/cache-basics/comparison": comparison,
    "/api/sessions": [],
  });
}

async function openScenario(options: { profile?: unknown; storage?: ReturnType<typeof memoryViewStateStorage> } = {}) {
  const app = renderBaselineApp({ routes: routes(), profile: options.profile ?? simulating, ...(options.storage ? { storage: options.storage } : {}) });
  await app.user.click(await screen.findByRole("button", { name: /cache basics/i }));
  return app;
}

const requestsTo = (calls: string[], prefix: string) => calls.filter((call) => call.startsWith(prefix));

describe("baseline: Learn vendor simulation", () => {
  afterEach(resetBaselineApp);

  it("shows the picker with the default model and the assumptions, the cache column and note", async () => {
    await openScenario();

    await expectPickerBar();
    await expectSimulationNote();
  });

  it("shows the sources of the picked vendor under the table", async () => {
    await openScenario();
    await expectPickerBar();

    expectSourcesFooter();
  });

  it("re-simulates the open scenario on the picked model", async () => {
    const { user, transportCalls } = await openScenario();
    await expectSimulationNote();

    await pickModel(user, "gpt-6.1-sol");

    await expectSimulationNote("gpt-6.1-sol");
    expect(requestsTo(transportCalls, "/api/learn/scenarios/cache-basics/simulation").at(-1)).toBe("/api/learn/scenarios/cache-basics/simulation?model=gpt-6.1-sol");
  });

  it("remembers the picked model between visits", async () => {
    const storage = memoryViewStateStorage();
    const first = await openScenario({ storage });
    await pickModel(first.user, "gpt-6.1-sol");
    await expectSimulationNote("gpt-6.1-sol");
    expect(storage.get("learnSimulationModel")).toBe("gpt-6.1-sol");
    first.unmount();

    await openScenario({ storage });

    expect(await screen.findByLabelText("Simulate on")).toHaveValue("gpt-6.1-sol");
    await expectSimulationNote("gpt-6.1-sol");
  });

  it("falls back to the default model when the stored one is not simulated", async () => {
    const storage = memoryViewStateStorage();
    storage.set("learnSimulationModel", "gone-model");

    await openScenario({ storage });

    expect(await screen.findByLabelText("Simulate on")).toHaveValue("claude-sonnet-5.5");
  });

  it("shows How vendors differ for a turn with a cache event", async () => {
    await openScenario();

    await expectVendorDifferences();
  });

  it("has a Vendors tab with the sortable comparison, and adding a model refetches it with the models, kept between visits", async () => {
    const storage = memoryViewStateStorage();
    const { user, transportCalls } = await openScenario({ storage });
    await expectVendorsTab(user);
    expect(requestsTo(transportCalls, "/api/learn/scenarios/cache-basics/comparison").length).toBeGreaterThan(0);

    await addModelInVendorsTab(user, "claude-opus-5.5");

    await waitFor(() =>
      expect(requestsTo(transportCalls, "/api/learn/scenarios/cache-basics/comparison").at(-1)).toBe(
        "/api/learn/scenarios/cache-basics/comparison?models=claude-sonnet-5.5%2Cgpt-6.1-sol%2Cclaude-opus-5.5",
      ),
    );
    expect(storage.get("learnVendorsExtraModels")).toEqual(["claude-opus-5.5"]);
  });

  it("shows no picker, sources or vendor profiles request when the product has no vendor simulation", async () => {
    const { transportCalls } = await openScenario({ profile: dashboardProfile });
    await screen.findByRole("heading", { name: "Cache Basics" });

    expectNoSimulation();
    expect(requestsTo(transportCalls, "/api/vendors")).toEqual([]);
    expect(requestsTo(transportCalls, "/api/learn/scenarios/cache-basics/comparison")).toEqual([]);
  });
});
