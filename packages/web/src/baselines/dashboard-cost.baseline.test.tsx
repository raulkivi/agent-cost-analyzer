// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the Dashboard's cost tabs (Cost over
// time, Compare, Project). Must stay green through phases 2 and 3 (routes,
// feature split), so it asserts visible content only and reaches each tab by user actions.
import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InsightsDataset, Session } from "@agent-cost-analyzer/domain";
import { COST_FIXTURE_NOW, sampleCostComparison, sampleCostSeries, sampleCostVariance, sampleProjectCost, THREE_PROJECTS } from "../test-support/cost-fixture.js";
import { sampleInsightsDataset } from "../test-support/insights-fixture.js";
import { chartTableRows, renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes, tableHeaders, tileValues } from "./baseline-app.js";
import { dashboardProfile } from "./dashboard-profile.js";

const sessionSummary: Session = { id: "s1", mode: "analyze", title: "Fix tests", model: "claude", usageDataAvailable: true, turns: [], turnCount: 2, costAiCredits: { known: false, reason: "not extracted" } };

// Three projects, so Compare has something to compare.
const base = sampleInsightsDataset();
const dataset: InsightsDataset = {
  ...base,
  sessions: base.sessions.map((session) => (session.key === "cc:s2" ? { ...session, projectId: "billing" } : session)),
  turns: base.turns.map((turn) => (turn.key === "cc:s2:0" ? { ...turn, projectId: "billing" } : turn.key === "cc:s1:1" ? { ...turn, projectId: "tools" } : turn)),
  projects: [{ id: "portal", name: "Customer portal" }, { id: "billing", name: "Billing service" }, { id: "tools", name: "Internal tools" }],
};

async function openTab(tab: string, projects: string[] = []) {
  const dayRange = { since: "2026-05-11", until: "2026-11-06" };
  const app = renderBaselineApp({
    profile: dashboardProfile,
    routes: standaloneBaselineRoutes({
      "/api/sessions": [sessionSummary],
      "/api/insights": dataset,
      "/api/cost/timeseries": (path: string) => sampleCostSeries(THREE_PROJECTS, path.includes("bucket=day") ? { bucket: "day", range: dayRange } : {}),
      "/api/cost/compare": sampleCostComparison(),
      "/api/cost/project": sampleProjectCost(),
      "/api/cost/variance": sampleCostVariance(),
    }),
  });
  await app.user.click(await screen.findByLabelText("Analyze"));
  await app.user.click(await screen.findByLabelText("Dashboard"));
  await screen.findByRole("heading", { name: "Insights across all providers" });
  for (const [index, project] of projects.entries()) {
    const option = within(screen.getByRole("listbox", { name: "Project" })).getByRole("option", { name: new RegExp(project) });
    if (index > 0) await app.user.keyboard("{Control>}");
    await app.user.click(option);
    if (index > 0) await app.user.keyboard("{/Control}");
  }
  await app.user.click(within(screen.getByRole("radiogroup", { name: "Dashboard view" })).getByLabelText(tab));
  return app;
}

const tableWithHeader = (header: string) => screen.getAllByRole("table").find((table) => within(table).queryByRole("columnheader", { name: header }))!;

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
    await screen.findByRole("group", { name: "Total cost" });

    expect(screen.getByLabelText("Last 90 days")).toBeChecked();
    expect(screen.getByLabelText("Week")).toBeChecked();
    expect(screen.getByLabelText("AI Credits")).toBeChecked();
    expect(screen.getByLabelText("As of use")).toBeChecked();
    expect(tileValues(screen.getByRole("main"), ["Total cost", "Cost per active day", "Coverage"])).toEqual({
      "Total cost": "1,134.00 AI Credits454 of 468 turns known",
      "Cost per active day": "unknown0 active days",
      Coverage: "97%454 of 468 turns known",
    });
  });

  it("Cost over time: says that turns without a known cost are left out, never counted as 0", async () => {
    await openTab("Cost over time");

    expect(await screen.findByText("Some turns have no known cost: 454 of 468 turns known. Totals cover only those turns; unknown cost is never counted as 0.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "3 projects" })).toBeInTheDocument();
    expect(screen.getByText("Cost over time · weekly · AI Credits · as of use · preferred basis")).toBeInTheDocument();
  });

  it("Cost over time: gives the chart a table with a gap week as unknown", async () => {
    const { user } = await openTab("Cost over time");
    await screen.findByRole("group", { name: "Total cost" });

    await user.click(screen.getByRole("button", { name: "View as table" }));

    const table = screen.getByRole("table", { name: /Cost over time/ });
    expect(tableHeaders(table)).toEqual(["Week", "Customer portal (AI Credits)", "Billing service (AI Credits)", "Internal tools (AI Credits)", "Coverage"]);
    const rows = chartTableRows(table);
    expect(rows).toHaveLength(15);
    expect(rows[0]).toEqual(["Week of Aug 3, 2026", "38.00", "22.00", "10.00", "all 36 turns known"]);
    expect(rows[7]).toEqual(["Week of Sep 21, 2026", "39.00", "23.00", "unknown", "24 of 36 turns known"]);
    expect(screen.getByText(/Price change Oct 7, 2026/)).toBeInTheDocument();
  });

  it("Compare: asks for two or more projects when fewer are selected", async () => {
    await openTab("Compare", ["Customer portal"]);

    expect(screen.getByText("Compare needs two or more projects.")).toBeInTheDocument();
    expect(screen.getByText("Select projects in the Project list box, or clear selections that leave fewer than two.")).toBeInTheDocument();
  });

  it("Compare: tabulates the selected projects, with the unknown change and coverage shown as such", async () => {
    await openTab("Compare", ["Customer portal", "Billing service", "Internal tools"]);
    expect(await screen.findByText("Compare · as of use · preferred basis · vs previous period")).toBeInTheDocument();

    const table = tableWithHeader("Project");
    expect(tableHeaders(table)).toEqual(["Project", "Total (AI Credits)", "Change", "Per session (AI Credits)", "Per active day (AI Credits)", "Share", "Cache-hit ratio", "Output share", "Coverage"]);
    expect(chartTableRows(table)).toEqual([
      ["Customer portal", "603.00", "+17.8%", "2.82", "10.40", "52.7%", "71.0%", "9.1%", "98%"],
      ["Billing service", "364.00", "+20.9%", "2.74", "7.43", "31.8%", "71.0%", "9.1%", "99%"],
      ["Internal tools", "177.00", "unknown", "1.84", "4.78", "15.5%", "71.0%", "9.1%", "84%"],
      ["Selection", "1,144.00", "unknown", "2.58", "", "100.0%", "", "", "95%"],
    ]);
    expect(screen.getByText(/Internal tools: 84% of turns have a known cost \(806 of 960 turns known\), so its total covers only those; unknown is never counted as 0\./)).toBeInTheDocument();
  });

  it("Project: asks for exactly one project when none is selected", async () => {
    await openTab("Project");

    expect(screen.getByText("Select one project in the Project list box to see inside it.")).toBeInTheDocument();
  });

  it("Project: shows the vendor and model split, and why the cost changed between two months", async () => {
    const { user } = await openTab("Project", ["Customer portal"]);
    await screen.findByRole("heading", { name: "Cost by vendor" });
    expect(screen.getByText("Customer portal · as of use · preferred basis · 300.00 AI Credits")).toBeInTheDocument();

    for (const toggle of screen.getAllByRole("button", { name: "View as table" })) await user.click(toggle);

    expect(chartTableRows(screen.getByRole("table", { name: "Cost by vendor (AI Credits)" }))).toEqual([["Anthropic", "39,180.00", "39,180.00"], ["OpenAI", "17,920.00", "17,920.00"]]);
    expect(chartTableRows(screen.getByRole("table", { name: "Anthropic models" }))).toEqual([["claude-sonnet-5.5", "28,410.00", "28,410.00"], ["claude-opus-5.5", "10,770.00", "10,770.00"]]);
    expect(chartTableRows(screen.getByRole("table", { name: "Anthropic tokens by type" })).map((row) => row.slice(0, 2))).toEqual([["Uncached input", "6.2M"], ["Cache write", "2M"], ["Cache read", "31.4M"], ["Reasoning", "500K"], ["Output", "1.1M"]]);
    expect(chartTableRows(screen.getByRole("table", { name: /Why cost changed: Aug 2026 to Nov 2026/ }))).toEqual([
      ["Aug 2026", "18,240.00"], ["Usage", "+4,130.00"], ["Price", "−1,860.00"], ["Mix", "+610.00"], ["Nov 2026", "21,120.00"],
    ]);
    expect(screen.getByText("2 turns in Nov 2026 have no priced figure and are not explained (Cannot price: unknown model).")).toBeInTheDocument();
    expect(screen.getByText("No Copilot turns with both a billed and a priced figure in this project and range.")).toBeInTheDocument();
  });
});
