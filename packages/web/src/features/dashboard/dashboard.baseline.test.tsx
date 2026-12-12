// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 3: the dashboard baselines (Overview, the cost tabs,
// Billing) run against the feature folder alone, over an in-memory transport
// and route (no App, no fetch). The expectations are the phase 0 baselines'
// own (test-support/dashboard-*-expectations.ts).
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InsightsDataset, StatementAnswer } from "@agent-cost-analyzer/domain";
import type { InMemoryAnswers } from "../../api-client/in-memory-transport.js";
import { COST_FIXTURE_NOW, sampleCostComparison, sampleCostVariance, sampleProjectCost } from "../../test-support/cost-fixture.js";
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
} from "../../test-support/dashboard-billing-expectations.js";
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
} from "../../test-support/dashboard-cost-expectations.js";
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
} from "../../test-support/dashboard-overview-expectations.js";
import { sampleEstimate } from "../../test-support/estimate-sample.js";
import { renderFeature } from "../../test-support/feature-harness.js";
import { sampleInsightsDataset } from "../../test-support/insights-fixture.js";
import { Dashboard } from "./index.js";

// The standalone app's profile: every tab, and the savings slot the shell passes in.
const STANDALONE = { crossProviderInsights: true, costAnalysis: true, projectsAndBilling: true };

async function mountDashboard(answers: InMemoryAnswers, hash = "#/analyze/dashboard") {
  const feature = renderFeature(() => <Dashboard features={STANDALONE} savings={<p>The savings report</p>} />, { hash, answers });
  await screen.findByRole("heading", { name: "Insights across all providers" });
  return feature;
}

const methods = (calls: { method: string }[]) => [...new Set(calls.map((call) => call.method))];

describe("feature baseline: dashboard, alone over an in-memory transport and route", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("A feature test must not reach fetch")));
    vi.useFakeTimers({ toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe("overview", () => {
    beforeEach(() => vi.setSystemTime(OVERVIEW_NOW));
    const open = async (dataset: InsightsDataset = sampleInsightsDataset()) => {
      const feature = await mountDashboard({ getInsights: dataset });
      if (dataset.sessions.length > 0) await screen.findByRole("region", { name: "What happened" });
      return feature;
    };

    it("shows the title, the range with 30 days chosen, every view and the cost basis", async () => {
      const { transport } = await open();

      expectToolbar();
      expect(transport.calls).toEqual([{ method: "getInsights", params: { since: "2026-09-11", limit: 200 } }]);
    });

    it("shows the headline tiles, with coverage where a figure is partly unknown", async () => {
      await open();

      expectHeadlineTiles();
    });

    it("explains what happened in plain sentences", async () => {
      await open();

      expectNarrative();
    });

    it("names a provider that could not be read instead of leaving it out silently", async () => {
      await open();

      expectUnreadProviderNamed();
    });

    it("gives each chart a table, with a day's unknown turns noted and not counted as 0", async () => {
      const { user } = await open();

      await expectChartTables(user);
    });

    it("lists the signals to review and the most expensive sessions, with a dash for unknown credits", async () => {
      await open();

      expectSignalsAndSessions();
    });

    it("filters every figure by a list box value, and an unattributed repository keeps its credits unknown", async () => {
      const { user, transport } = await open();

      await expectListBoxFiltering(user);
      // Selections filter the loaded rows: no new request.
      expect(transport.calls).toHaveLength(1);
    });

    it("says the range is empty, and offers all time, when no session falls in it", async () => {
      const { user, transport } = await open(emptyDataset());
      await screen.findByText("No sessions in this date range from any provider.");

      await expectEmptyRangeOffer(user);
      await vi.waitFor(() => expect(transport.calls.at(-1)).toEqual({ method: "getInsights", params: { limit: 200 } }));
    });
  });

  describe("cost tabs", () => {
    beforeEach(() => vi.setSystemTime(COST_FIXTURE_NOW));
    const openTab = async (tab: string, projects: string[] = []) => {
      const feature = await mountDashboard({
        getInsights: costDataset,
        getCostTimeSeries: (params: unknown) => costSeriesFor((params as { bucket?: string }).bucket),
        getCostComparison: sampleCostComparison(),
        getProjectCost: sampleProjectCost(),
        getCostVariance: sampleCostVariance(),
      });
      await screen.findByRole("listbox", { name: "Project" });
      await chooseProjectsAndTab(feature.user, tab, projects);
      return feature;
    };

    it("Cost over time: shows the filters with their defaults and the headline tiles with coverage", async () => {
      const { transport } = await openTab("Cost over time");

      await expectCostOverTimeDefaults();
      expect(methods(transport.calls)).toEqual(["getInsights", "getCostTimeSeries"]);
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
      const { transport } = await openTab("Compare", ["Customer portal"]);

      expectCompareNeedsTwo();
      expect(methods(transport.calls)).toEqual(["getInsights"]);
    });

    it("Compare: tabulates the selected projects, with the unknown change and coverage shown as such", async () => {
      const { transport } = await openTab("Compare", ["Customer portal", "Billing service", "Internal tools"]);

      await expectCompareTable();
      expect(transport.calls.find((call) => call.method === "getCostComparison")?.params).toMatchObject({ groupBy: "project", ids: ["portal", "billing", "tools"] });
    });

    it("Project: asks for exactly one project when none is selected", async () => {
      await openTab("Project");

      expectProjectNeedsOne();
    });

    it("Project: shows the vendor and model split, and why the cost changed between two months", async () => {
      const { user, transport } = await openTab("Project", ["Customer portal"]);

      await expectProjectBreakdown(user);
      expect(methods(transport.calls)).toEqual(["getInsights", "getProjectCost", "getCostVariance"]);
    });
  });

  describe("billing tab", () => {
    beforeEach(() => vi.setSystemTime(COST_FIXTURE_NOW));
    const openBilling = async (statement: StatementAnswer = draft, dataset: InsightsDataset = billingDataset()) => {
      const feature = await mountDashboard({ getInsights: dataset, getStatement: statement, getCostEstimate: sampleEstimate() });
      await feature.user.click(within(await screen.findByRole("tablist", { name: "Dashboard views" })).getByRole("tab", { name: "Billing" }));
      return feature;
    };

    it("opens on the first project and the last ended month, as a draft with exact dates", async () => {
      const { transport } = await openBilling();

      await expectDraftOnDefaults();
      expect(transport.calls.find((call) => call.method === "getStatement")?.params).toEqual({ projectId: "portal", period: "2026-10" });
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
      const { user, transport } = await openBilling();

      await expectIssueNeedsConfirmation(user);
      expect(methods(transport.calls)).not.toContain("issueStatement");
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
      const { transport } = await openBilling();

      await expectEstimateRange();
      expect(methods(transport.calls)).toContain("getCostEstimate");
    });

    it("offers to create a project when there are none", async () => {
      await openBilling(draft, noProjectsDataset());

      await expectCreateProjectOffer();
    });
  });
});
