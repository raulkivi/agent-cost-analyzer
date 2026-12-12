// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the Dashboard's cost tabs (Cost over
// time, Compare, Project). Must stay green through phases 2 and 3 (routes,
// feature split), so it asserts visible content only and reaches each tab by user actions.
// The expectations are shared with the feature's own baseline (task 3.4).
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import { COST_FIXTURE_NOW, sampleCostComparison, sampleCostVariance, sampleProjectCost } from "../test-support/cost-fixture.js";
import {
  chooseProjectsAndTab,
  costDataset,
  costSeriesFor,
  expectCompareNeedsTwo,
  expectCompareTable,
  expectCostOverTimeDefaults,
  expectCostOverTimeTable,
  expectCostOverTimeUnknownLeftOut,
  expectProjectBreakdown,
  expectProjectNeedsOne,
} from "../test-support/dashboard-cost-expectations.js";
import { sessionSummary } from "../test-support/dashboard-overview-expectations.js";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes } from "./baseline-app.js";
import { dashboardProfile } from "./dashboard-profile.js";

async function openTab(tab: string, projects: string[] = []) {
  const app = renderBaselineApp({
    profile: dashboardProfile,
    routes: standaloneBaselineRoutes({
      "/api/sessions": [sessionSummary],
      "/api/insights": costDataset,
      "/api/cost/timeseries": (path: string) => costSeriesFor(path.includes("bucket=day") ? "day" : undefined),
      "/api/cost/compare": sampleCostComparison(),
      "/api/cost/project": sampleProjectCost(),
      "/api/cost/variance": sampleCostVariance(),
    }),
  });
  await app.user.click(await screen.findByLabelText("Analyze"));
  await app.user.click(await screen.findByRole("tab", { name: "Dashboard" }));
  await screen.findByRole("heading", { name: "Insights across all providers" });
  await chooseProjectsAndTab(app.user, tab, projects);
  return app;
}

describe("baseline: dashboard cost tabs", () => {
  // The tabs ask for ranges computed from the clock; the fixtures are keyed by
  // path, and Date alone is faked so user events keep their timers.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(COST_FIXTURE_NOW);
  });
  afterEach(() => {
    resetBaselineApp();
    vi.useRealTimers();
  });

  it("Cost over time: shows the filters with their defaults and the headline tiles with coverage", async () => {
    await openTab("Cost over time");

    await expectCostOverTimeDefaults();
  });

  it("Cost over time: says that turns without a known cost are left out, never counted as 0", async () => {
    await openTab("Cost over time");

    await expectCostOverTimeUnknownLeftOut();
  });

  it("Cost over time: gives the chart a table with a gap week as unknown", async () => {
    const { user } = await openTab("Cost over time");

    await expectCostOverTimeTable(user);
  });

  it("Compare: asks for two or more projects when fewer are selected", async () => {
    await openTab("Compare", ["Customer portal"]);

    expectCompareNeedsTwo();
  });

  it("Compare: tabulates the selected projects, with the unknown change and coverage shown as such", async () => {
    await openTab("Compare", ["Customer portal", "Billing service", "Internal tools"]);

    await expectCompareTable();
  });

  it("Project: asks for exactly one project when none is selected", async () => {
    await openTab("Project");

    expectProjectNeedsOne();
  });

  it("Project: shows the vendor and model split, and why the cost changed between two months", async () => {
    const { user } = await openTab("Project", ["Customer portal"]);

    await expectProjectBreakdown(user);
  });
});
