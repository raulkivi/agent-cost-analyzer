// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the savings report, reached from the
// Dashboard's Savings tab. Must stay green through phases 2 and 3 (routes,
// feature split), so it asserts visible content only and reaches the view by user actions.
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import type { SavingsReport } from "@agent-cost-analyzer/domain";
import { sampleInsightsDataset } from "../test-support/insights-fixture.js";
import { makeSavingsReport, SAVINGS_FIXTURE_NOW } from "../test-support/savings-fixture.js";
import {
  emptyReport,
  expectAiCreditsRanking,
  expectChangeDetail,
  expectFiltersAndWindow,
  expectNotAnalysedSection,
  expectSimulatedSection,
  expectUnknownAmountsNote,
  expectUsDollarsRow,
  expectWiderWindowOffer,
  sessionSummary,
  unpricedReport,
} from "../test-support/savings-expectations.js";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes } from "./baseline-app.js";
import { dashboardProfile } from "./dashboard-profile.js";

const routesFor = (report: SavingsReport) => standaloneBaselineRoutes({ "/api/sessions": [sessionSummary], "/api/insights": sampleInsightsDataset(), "/api/savings": report });

async function openSavings(report: SavingsReport = makeSavingsReport()) {
  const app = renderBaselineApp({ profile: dashboardProfile, routes: routesFor(report) });
  await app.user.click(await screen.findByLabelText("Analyze"));
  await app.user.click(await screen.findByRole("tab", { name: "Dashboard" }));
  await screen.findByRole("heading", { name: "Insights across all providers" });
  await app.user.click(within(screen.getByRole("tablist", { name: "Dashboard views" })).getByRole("tab", { name: "Savings" }));
  await screen.findByText("Savings report ready");
  return app;
}

describe("baseline: savings report", () => {
  // The window ("last 30 days") is computed from the clock; pin Date so the
  // request does not depend on today. Only Date is faked, user events keep their timers.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(SAVINGS_FIXTURE_NOW);
  });
  afterEach(() => {
    resetBaselineApp();
    vi.useRealTimers();
  });

  it("shows the filters with their defaults and the window the report covers", async () => {
    await openSavings();

    expectFiltersAndWindow();
  });

  it("ranks the AI Credits changes with ranges, and marks the inferred and unpriced ones", async () => {
    await openSavings();

    expectAiCreditsRanking();
  });

  it("lists a Claude Code change in US dollars, apart from the AI Credits ones", async () => {
    await openSavings();

    expectUsDollarsRow();
  });

  it("keeps simulated savings in their own unranked section, marked Simulated", async () => {
    await openSavings();

    expectSimulatedSection();
  });

  it("lists what was not analysed and claims no saving for it", async () => { // codespell:ignore analysed
    await openSavings();

    expectNotAnalysedSection();
  });

  it("opens a change's detail: the bound it claims, its evidence, what to change and the sessions behind it", async () => {
    const { user } = await openSavings();

    await expectChangeDetail(user);
  });

  it("says in a note that all amounts are unknown, not zero, when no model has a price", async () => {
    await openSavings(unpricedReport());

    expectUnknownAmountsNote();
  });

  it("offers a wider window when nothing is found at all", async () => {
    const app = renderBaselineApp({ profile: dashboardProfile, routes: routesFor(emptyReport()) });
    await app.user.click(await screen.findByLabelText("Analyze"));
    await app.user.click(await screen.findByRole("tab", { name: "Dashboard" }));
    await app.user.click(within(await screen.findByRole("tablist", { name: "Dashboard views" })).getByRole("tab", { name: "Savings" }));

    await expectWiderWindowOffer();
  });
});
