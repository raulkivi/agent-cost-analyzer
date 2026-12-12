// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The dashboard cost tabs' baseline fixtures and expectations (Cost over
// time, Compare, Project), shared by the whole App
// (baselines/dashboard-cost.baseline.test.tsx, phase 0) and the feature
// folder alone (features/dashboard/dashboard.baseline.test.tsx, phase 3).
// No mounting here.
import { screen, within } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { expect } from "vitest";
import type { CostSeries, InsightsDataset } from "@agent-cost-analyzer/domain";
import { chartTableRows, tableHeaders, tileValues } from "../baselines/baseline-app.js";
import { sampleCostSeries, THREE_PROJECTS } from "./cost-fixture.js";
import { sampleInsightsDataset } from "./insights-fixture.js";

// The App's main region, or the page when the feature is mounted alone.
const dashboardRoot = () => screen.queryByRole("main") ?? document.body;

type User = ReturnType<typeof userEvent.setup>;

// Three projects, so Compare has something to compare.
const base = sampleInsightsDataset();
export const costDataset: InsightsDataset = {
  ...base,
  sessions: base.sessions.map((session) => (session.key === "cc:s2" ? { ...session, projectId: "billing" } : session)),
  turns: base.turns.map((turn) => (turn.key === "cc:s2:0" ? { ...turn, projectId: "billing" } : turn.key === "cc:s1:1" ? { ...turn, projectId: "tools" } : turn)),
  projects: [{ id: "portal", name: "Customer portal" }, { id: "billing", name: "Billing service" }, { id: "tools", name: "Internal tools" }],
};

// The series answer: by day for the KPIs' previous period, else the weekly chart.
export function costSeriesFor(bucket: string | undefined): CostSeries {
  return sampleCostSeries(THREE_PROJECTS, bucket === "day" ? { bucket: "day", range: { since: "2026-05-11", until: "2026-11-06" } } : {});
}

// Selects the projects in the Project list box (Ctrl adds), then opens the tab.
export async function chooseProjectsAndTab(user: User, tab: string, projects: string[] = []): Promise<void> {
  for (const [index, project] of projects.entries()) {
    const option = within(screen.getByRole("listbox", { name: "Project" })).getByRole("option", { name: new RegExp(project) });
    if (index > 0) await user.keyboard("{Control>}");
    await user.click(option);
    if (index > 0) await user.keyboard("{/Control}");
  }
  await user.click(within(screen.getByRole("tablist", { name: "Dashboard views" })).getByRole("tab", { name: tab }));
}

const tableWithHeader = (header: string) => screen.getAllByRole("table").find((table) => within(table).queryByRole("columnheader", { name: header }))!;

export async function expectCostOverTimeDefaults(): Promise<void> {
  await screen.findByRole("group", { name: "Total cost" });

  expect(screen.getByLabelText("Last 90 days")).toBeChecked();
  expect(screen.getByLabelText("Week")).toBeChecked();
  expect(screen.getByLabelText("AI Credits")).toBeChecked();
  expect(screen.getByLabelText("As of use")).toBeChecked();
  expect(tileValues(dashboardRoot(), ["Total cost", "Cost per active day", "Coverage"])).toEqual({
    "Total cost": "1,134.00 AI Credits454 of 468 turns known",
    "Cost per active day": "unknown0 active days",
    Coverage: "97%454 of 468 turns known",
  });
}

export async function expectCostOverTimeUnknownLeftOut(): Promise<void> {
  expect(await screen.findByText("Some turns have no known cost: 454 of 468 turns known. Totals cover only those turns; unknown cost is never counted as 0.")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "3 projects" })).toBeInTheDocument();
  expect(screen.getByText("Cost over time · weekly · AI Credits · as of use · preferred basis")).toBeInTheDocument();
}

export async function expectCostOverTimeTable(user: User): Promise<void> {
  await screen.findByRole("group", { name: "Total cost" });

  await user.click(screen.getByRole("button", { name: "View as table" }));

  const table = screen.getByRole("table", { name: /Cost over time/ });
  // Ledger v2 4.3b: the chart core's table (charts-core.md §4) gives the reason for an unknown figure in a Note column.
  expect(tableHeaders(table)).toEqual(["Week", "Customer portal (AI Credits)", "Billing service (AI Credits)", "Internal tools (AI Credits)", "Coverage", "Note"]);
  const rows = chartTableRows(table);
  expect(rows).toHaveLength(15);
  expect(rows[0]).toEqual(["Week of Aug 3, 2026", "38.00", "22.00", "10.00", "all 36 turns known", ""]);
  expect(rows[7]).toEqual(["Week of Sep 21, 2026", "39.00", "23.00", "unknown", "24 of 36 turns known", "Internal tools (AI Credits): no known cost for these turns"]);
  expect(screen.getByText(/Price change Oct 7, 2026/)).toBeInTheDocument();
}

export function expectCompareNeedsTwo(): void {
  expect(screen.getByText("Compare needs two or more projects.")).toBeInTheDocument();
  expect(screen.getByText("Select projects in the Project list box, or clear selections that leave fewer than two.")).toBeInTheDocument();
}

export async function expectCompareTable(): Promise<void> {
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
}

export function expectProjectNeedsOne(): void {
  expect(screen.getByText("Select one project in the Project list box to see inside it.")).toBeInTheDocument();
}

export async function expectProjectBreakdown(user: User): Promise<void> {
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
}
