// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: replaying a session on another model
// and comparing models. Must stay green through phases 2 and 3 (routes,
// feature split), so it asserts visible content only and reaches the views by user actions.
import { screen } from "@testing-library/react";
import { afterEach, describe, it } from "vitest";
import {
  comparison,
  expectCompareModels,
  expectCoverageAndSelfCheck,
  expectOffRemovesFigures,
  expectPickerOffersVendorModels,
  expectSimulatedColumn,
  expectSummaryPanel,
  expectSummaryStrip,
  expectTurnSideBySide,
  full,
  summary,
} from "../test-support/replay-expectations.js";
import { makeReplay, REPLAY_PROFILES } from "../test-support/replay-fixture.js";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes } from "./baseline-app.js";
import { dashboardProfile } from "./dashboard-profile.js";

const profile = { ...dashboardProfile, features: { ...dashboardProfile.features, vendorSimulation: true, sessionReplay: true } };

async function openSession() {
  const app = renderBaselineApp({
    profile,
    routes: standaloneBaselineRoutes({
      "/api/sessions": [summary],
      "/api/sessions/s1": full,
      "/api/vendors": REPLAY_PROFILES,
      "/api/sessions/s1/replay": makeReplay(),
      "/api/sessions/s1/replay/compare": comparison,
    }),
  });
  await app.user.click(await screen.findByLabelText("Analyze"));
  await app.user.click(await screen.findByRole("button", { name: /Refactor the loader/ }));
  await screen.findByRole("heading", { name: "Refactor the loader" });
  return app;
}

async function replayOn(model: string) {
  const app = await openSession();
  await app.user.selectOptions(await screen.findByLabelText("Replay on"), model);
  await screen.findByRole("region", { name: "Replay summary" });
  return app;
}

describe("baseline: session replay on another model", () => {
  afterEach(resetBaselineApp);

  it("offers the vendors' models, marks the session's own, and says which cannot be simulated", async () => {
    await openSession();

    await expectPickerOffersVendorModels();
  });

  it("summarizes measured against simulated, in the words 'would have cost about'", async () => {
    await replayOn("claude-sonnet-5.5");

    expectSummaryStrip();
  });

  it("says how many turns were replayed, why one was not, and that the replay matches the log", async () => {
    await replayOn("claude-sonnet-5.5");

    expectCoverageAndSelfCheck();
  });

  it("adds a Simulated column to the turns table, with the unreplayed turn's reason and no invented figure", async () => {
    await replayOn("claude-sonnet-5.5");

    expectSimulatedColumn();
  });

  it("shows the selected turn's measured and simulated figures side by side, marked Partial", async () => {
    await replayOn("claude-sonnet-5.5");

    expectTurnSideBySide();
  });

  it("opens the summary panel with prices, coverage, self-check and the assumptions a replay cannot know", async () => {
    const { user } = await replayOn("claude-sonnet-5.5");

    await expectSummaryPanel(user);
  });

  it("removes the replay figures again on Off", async () => {
    const { user } = await replayOn("claude-sonnet-5.5");

    await expectOffRemovesFigures(user);
  });

  it("compares models by their simulated totals, an unpriced model as unknown", async () => {
    const { user } = await replayOn("claude-haiku-5.5");

    await expectCompareModels(user);
  });
});
