// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the Dashboard's Billing tab (statement
// and estimate). Must stay green through phases 2 and 3 (routes, feature
// split), so it asserts visible content only and reaches the tab by user actions.
// The expectations are shared with the feature's own baseline (task 3.4).
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, it, vi } from "vitest";
import type { InsightsDataset, StatementAnswer } from "@agent-cost-analyzer/domain";
import { COST_FIXTURE_NOW } from "../test-support/cost-fixture.js";
import {
  billingDataset,
  draft,
  expectCreateProjectOffer,
  expectDraftOnDefaults,
  expectEstimateRange,
  expectFrozenWithDiff,
  expectIssueNeedsConfirmation,
  expectOpenPeriodReason,
  expectStatementLines,
  expectTotals,
  issuedAnswer,
  noProjectsDataset,
  openPeriodAnswer,
} from "../test-support/dashboard-billing-expectations.js";
import { sessionSummary } from "../test-support/dashboard-overview-expectations.js";
import { sampleEstimate } from "../test-support/estimate-sample.js";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes } from "./baseline-app.js";
import { dashboardProfile } from "./dashboard-profile.js";

async function openBilling(statement: StatementAnswer = draft, dataset: InsightsDataset = billingDataset()) {
  const app = renderBaselineApp({
    profile: dashboardProfile,
    routes: standaloneBaselineRoutes({ "/api/sessions": [sessionSummary], "/api/insights": dataset, "/api/statements": statement, "/api/estimates": sampleEstimate() }),
  });
  await app.user.click(await screen.findByLabelText("Analyze"));
  await app.user.click(await screen.findByRole("tab", { name: "Dashboard" }));
  await screen.findByRole("heading", { name: "Insights across all providers" });
  await app.user.click(within(screen.getByRole("tablist", { name: "Dashboard views" })).getByRole("tab", { name: "Billing" }));
  return app;
}

describe("baseline: dashboard billing tab", () => {
  // The period choices and the default (last ended month) come from the clock.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(COST_FIXTURE_NOW);
  });
  afterEach(() => {
    resetBaselineApp();
    vi.useRealTimers();
  });

  it("opens on the first project and the last ended month, as a draft with exact dates", async () => {
    await openBilling();

    await expectDraftOnDefaults();
  });

  it("lists the statement lines and says that a turn with unknown cost is not counted as 0", async () => {
    await openBilling();

    await expectStatementLines();
  });

  it("totals per currency with markup and fixed lines, and the amount in the project's own currency", async () => {
    await openBilling();

    await expectTotals();
  });

  it("asks for confirmation before issuing, and Cancel leaves the statement a draft", async () => {
    const { user } = await openBilling();

    await expectIssueNeedsConfirmation(user);
  });

  it("tags an issued statement Frozen and warns when a re-run now gives other figures", async () => {
    const { user } = await openBilling(issuedAnswer());

    await expectFrozenWithDiff(user);
  });

  it("says why a period that has not ended cannot be issued, and lists no issued statements yet", async () => {
    await openBilling(openPeriodAnswer());

    await expectOpenPeriodReason();
  });

  it("shows the estimate as a range at today's prices, never one number", async () => {
    await openBilling();

    await expectEstimateRange();
  });

  it("offers to create a project when there are none", async () => {
    await openBilling(draft, noProjectsDataset());

    await expectCreateProjectOffer();
  });
});
