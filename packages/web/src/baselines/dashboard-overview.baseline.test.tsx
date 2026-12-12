// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the standalone Dashboard and its
// Overview tab. Must stay green through phases 2 and 3 (routes, feature
// split), so it asserts visible content only and reaches the view by user actions.
// The expectations are shared with the feature's own baseline (task 3.4).
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import type { InsightsDataset } from "@agent-cost-analyzer/domain";
import { sampleInsightsDataset } from "../test-support/insights-fixture.js";
import {
  emptyDataset,
  expectChartTables,
  expectEmptyRangeOffer,
  expectHeadlineTiles,
  expectListBoxFiltering,
  expectNarrative,
  expectSignalsAndSessions,
  expectToolbar,
  expectUnreadProviderNamed,
  OVERVIEW_NOW,
  sessionSummary,
} from "../test-support/dashboard-overview-expectations.js";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes } from "./baseline-app.js";
import { dashboardProfile } from "./dashboard-profile.js";

async function openDashboard(dataset: InsightsDataset = sampleInsightsDataset()) {
  const app = renderBaselineApp({ profile: dashboardProfile, routes: standaloneBaselineRoutes({ "/api/sessions": [sessionSummary], "/api/insights": dataset }) });
  await app.user.click(await screen.findByLabelText("Analyze"));
  await app.user.click(await screen.findByRole("tab", { name: "Dashboard" }));
  await screen.findByRole("heading", { name: "Insights across all providers" });
  return app;
}

describe("baseline: dashboard overview", () => {
  // The dashboard asks for "the last 30 days" from the clock; the routes match
  // without the query, and only Date is faked so user events keep their timers.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(OVERVIEW_NOW);
  });
  afterEach(() => {
    resetBaselineApp();
    vi.useRealTimers();
  });

  it("shows the title, the range with 30 days chosen, every view and the cost basis", async () => {
    await openDashboard();

    expectToolbar();
  });

  it("shows the headline tiles, with coverage where a figure is partly unknown", async () => {
    await openDashboard();

    expectHeadlineTiles();
  });

  it("explains what happened in plain sentences", async () => {
    await openDashboard();

    expectNarrative();
  });

  it("names a provider that could not be read instead of leaving it out silently", async () => {
    await openDashboard();

    expectUnreadProviderNamed();
  });

  it("gives each chart a table, with a day's unknown turns noted and not counted as 0", async () => {
    const { user } = await openDashboard();

    await expectChartTables(user);
  });

  it("lists the signals to review and the most expensive sessions, with a dash for unknown credits", async () => {
    await openDashboard();

    expectSignalsAndSessions();
  });

  it("filters every figure by a list box value, and an unattributed repository keeps its credits unknown", async () => {
    const { user } = await openDashboard();

    await expectListBoxFiltering(user);
  });

  it("says the range is empty, and offers all time, when no session falls in it", async () => {
    const { user } = await openDashboard(emptyDataset());

    await expectEmptyRangeOffer(user);
  });
});
