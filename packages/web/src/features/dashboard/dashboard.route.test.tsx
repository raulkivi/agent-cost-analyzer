// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Task 3.4: the dashboard's state lives in the route (route-grammar.md §2,
// §4.2, §7, §8): range, cost basis, list box selections, each tab's filters,
// Billing's project and month, the tab and the Projects editor. The feature
// alone over an in-memory route and transport.
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InMemoryCall } from "../../api-client/in-memory-transport.js";
import { COST_FIXTURE_NOW, sampleCostComparison, sampleCostVariance, sampleProjectCost } from "../../test-support/cost-fixture.js";
import { costDataset, costSeriesFor } from "../../test-support/dashboard-cost-expectations.js";
import { draft } from "../../test-support/dashboard-billing-expectations.js";
import { sampleEstimate } from "../../test-support/estimate-sample.js";
import { renderFeature } from "../../test-support/feature-harness.js";
import { Dashboard } from "./index.js";

const STANDALONE = { crossProviderInsights: true, costAnalysis: true, projectsAndBilling: true };
// The extension: Overview, Cost over time and Compare (route-grammar.md §10).
const EXTENSION = { crossProviderInsights: false, costAnalysis: true, projectsAndBilling: false };
const PROJECTS_STATE = { status: "valid", file: { version: 1, projects: [], aliases: {}, captureRules: [] }, problems: [], location: "/x/projects.json" };

function mount(hash: string, features = STANDALONE) {
  return renderFeature(() => <Dashboard features={features} savings={features.projectsAndBilling ? <p>The savings report</p> : undefined} />, {
    hash,
    answers: {
      getInsights: costDataset,
      getCostTimeSeries: (params: unknown) => costSeriesFor((params as { bucket?: string }).bucket),
      getCostComparison: sampleCostComparison(),
      getProjectCost: sampleProjectCost(),
      getCostVariance: sampleCostVariance(),
      getStatement: draft,
      getCostEstimate: sampleEstimate(),
      getProjects: PROJECTS_STATE,
      getRepositoryList: { repositories: [], unattributed: [], providers: [] },
    },
  });
}

const callsTo = (calls: InMemoryCall[], method: string) => calls.filter((call) => call.method === method).map((call) => call.params);
const views = () => screen.getByRole("tablist", { name: "Dashboard views" });
const ready = () => screen.findByRole("tablist", { name: "Dashboard views" });
const listOption = (listBox: string, name: RegExp) => within(screen.getByRole("listbox", { name: listBox })).getByRole("option", { name });

describe("dashboard state in the route", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("A feature test must not reach fetch")));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(COST_FIXTURE_NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe("a URL opens with its state applied", () => {
    it("range, basis and selections: the range's data, the basis chosen and the selections listed", async () => {
      const { transport } = mount("#/analyze/dashboard?range=7&basis=billed&f.project=portal");
      await ready();

      expect(screen.getByLabelText("7 days")).toBeChecked();
      expect(within(screen.getByRole("group", { name: "Cost basis for totals" })).getByLabelText("Billed")).toBeChecked();
      expect(screen.getByRole("listitem", { name: "Project: Customer portal" })).toBeInTheDocument();
      expect(callsTo(transport.calls, "getInsights")).toEqual([{ since: "2026-10-30", limit: 200 }]);
    });

    it("Cost over time: its filters chosen, and the series asked for with them and the selections", async () => {
      const { transport } = mount("#/analyze/dashboard/cost-over-time?basis=billed&period=this-year&bucket=day&scale=own&unit=USD&pricing=today&f.project=portal,billing");
      await screen.findByRole("group", { name: "Total cost" });

      expect(within(views()).getByRole("tab", { name: "Cost over time" })).toHaveAttribute("aria-selected", "true");
      for (const label of ["This year", "Day", "USD", "Today's prices"]) expect(screen.getByLabelText(label)).toBeChecked();
      expect(callsTo(transport.calls, "getCostTimeSeries")[0]).toMatchObject({ since: "2026-01-01", until: "2026-11-06", bucket: "day", basis: "billed", pricing: "today", groupBy: "project", ids: ["portal", "billing"] });
    });

    it("Compare: its group and comparison period chosen, and asked for", async () => {
      const { transport } = mount("#/analyze/dashboard/compare?group=repository&versus=last-year&unit=USD");
      await screen.findByText(/^Compare · as of use/);

      expect(within(screen.getByRole("radiogroup", { name: "Group by" })).getByLabelText("Repository")).toBeChecked();
      expect(screen.getByRole("combobox", { name: "Compare with" })).toHaveValue("last-year");
      expect(screen.getByLabelText("USD")).toBeChecked();
      expect(callsTo(transport.calls, "getCostComparison")[0]).toMatchObject({ groupBy: "repository", comparePeriod: "last-year" });
    });

    it("Compare with group auto groups by repository when only repositories are selected (§2)", async () => {
      mount("#/analyze/dashboard/compare?f.repository=github.com%2Facme%2Fportal,github.com%2Facme%2Fplatform");
      await ready();

      expect(within(screen.getByRole("radiogroup", { name: "Group by" })).getByLabelText("Repository")).toBeChecked();
    });

    it("Project: its filters chosen inside the selected project", async () => {
      const { transport } = mount("#/analyze/dashboard/project?period=last-month&pricing=today&f.project=portal");
      await screen.findByRole("heading", { name: "Cost by vendor" });

      expect(screen.getByLabelText("Last month")).toBeChecked();
      expect(callsTo(transport.calls, "getProjectCost")[0]).toMatchObject({ projectId: "portal", since: "2026-10-01", until: "2026-10-31", pricing: "today" });
    });

    it("Billing: its project and month chosen, and that statement asked for", async () => {
      const { transport } = mount("#/analyze/dashboard/billing?project=billing&month=2026-09");
      await ready();

      expect(await screen.findByRole("combobox", { name: "Project" })).toHaveValue("billing");
      expect(screen.getByRole("combobox", { name: "Period" })).toHaveValue("2026-09");
      await waitFor(() => expect(callsTo(transport.calls, "getStatement")).toEqual([{ projectId: "billing", period: "2026-09" }]));
    });
  });

  describe("each change writes the route with the history rule of §7", () => {
    it("a tab pushes, keeping the range, basis and selections, with the new tab's default filters", async () => {
      const { source, user } = mount("#/analyze/dashboard?range=7&basis=billed&f.project=portal");
      await ready();

      await user.click(within(views()).getByRole("tab", { name: "Compare" }));

      expect(source.entries).toEqual(["#/analyze/dashboard?range=7&basis=billed&f.project=portal", "#/analyze/dashboard/compare?range=7&basis=billed&f.project=portal"]);
      expect(screen.getByRole("listitem", { name: "Project: Customer portal" })).toBeInTheDocument();
    });

    it("a range replaces and starts over: Overview, Preferred, no selections", async () => {
      const { source, user, transport } = mount("#/analyze/dashboard/compare?range=7&basis=billed&group=repository&f.project=portal,billing");
      await ready();

      await user.click(screen.getByLabelText("90 days"));

      expect(source.entries).toEqual(["#/analyze/dashboard?range=90"]);
      await waitFor(() => expect(within(views()).getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true"));
      expect(screen.queryByRole("listitem", { name: /^Project:/ })).not.toBeInTheDocument();
      expect(within(screen.getByRole("group", { name: "Cost basis for totals" })).getByLabelText("Preferred")).toBeChecked();
      expect(callsTo(transport.calls, "getInsights").at(-1)).toEqual({ since: "2026-08-08", limit: 200 });
    });

    it("the cost basis replaces", async () => {
      const { source, user } = mount("#/analyze/dashboard");
      await ready();

      await user.click(within(screen.getByRole("group", { name: "Cost basis for totals" })).getByLabelText("Priced"));

      expect(source.entries).toEqual(["#/analyze/dashboard?basis=priced"]);
    });

    it("a list box selection replaces; the dashboard's own Back undoes it with a replace, not a history step", async () => {
      const { source, user } = mount("#/analyze/dashboard");
      await ready();

      await user.click(listOption("Project", /Customer portal/));
      await user.keyboard("{Control>}");
      await user.click(listOption("Project", /Billing service/));
      await user.keyboard("{/Control}");
      expect(source.entries).toEqual(["#/analyze/dashboard?f.project=portal,billing"]);

      await user.click(within(screen.getByRole("region", { name: "Current selections" })).getByRole("button", { name: "Back" }));
      expect(source.entries).toEqual(["#/analyze/dashboard?f.project=portal"]);
      await user.click(screen.getByRole("button", { name: "Clear all" }));
      expect(source.entries).toEqual(["#/analyze/dashboard"]);
    });

    it("Cost over time's filters and scale replace", async () => {
      const { source, user } = mount("#/analyze/dashboard/cost-over-time");
      await screen.findByRole("group", { name: "Total cost" });

      await user.click(screen.getByLabelText("This year"));
      await user.click(screen.getByLabelText("Month"));
      await user.click(screen.getByLabelText("USD"));
      await user.click(screen.getByLabelText("Today's prices"));

      expect(source.entries).toEqual(["#/analyze/dashboard/cost-over-time?period=this-year&bucket=month&unit=USD&pricing=today"]);
    });

    it("Compare's group and comparison period replace", async () => {
      const { source, user } = mount("#/analyze/dashboard/compare");
      await screen.findByText(/^Compare · as of use/);

      await user.click(within(screen.getByRole("radiogroup", { name: "Group by" })).getByLabelText("Repository"));
      await user.selectOptions(screen.getByRole("combobox", { name: "Compare with" }), "last-year");

      expect(source.entries).toEqual(["#/analyze/dashboard/compare?group=repository&versus=last-year"]);
    });

    it("Billing's project and period replace, and a period the route cannot name stays on screen", async () => {
      const { source, user, transport } = mount("#/analyze/dashboard/billing");
      await screen.findByRole("heading", { name: /^Customer portal · 2026-10-01/ });

      await user.selectOptions(screen.getByRole("combobox", { name: "Project" }), "billing");
      await user.selectOptions(screen.getByRole("combobox", { name: "Period" }), "2026-09");

      expect(source.entries).toEqual(["#/analyze/dashboard/billing?project=billing&month=2026-09"]);
      await waitFor(() => expect(callsTo(transport.calls, "getStatement").at(-1)).toEqual({ projectId: "billing", period: "2026-09" }));
    });

    it("the Projects editor pushes, and its Back returns to the dashboard that opened it, as it was", async () => {
      const opener = "#/analyze/dashboard/billing?range=7&project=portal&month=2026-09";
      const { source, user } = mount(opener);
      await user.click(await screen.findByRole("button", { name: "Edit projects" }));
      expect(await screen.findByRole("heading", { name: "Projects" })).toBeInTheDocument();
      expect(source.entries).toEqual([opener, "#/analyze/projects"]);

      await user.click(screen.getByRole("button", { name: "← Back to the Dashboard" }));

      expect(await screen.findByRole("combobox", { name: "Period" })).toHaveValue("2026-09");
      expect(source.current()).toBe(opener);
      expect(source.length).toBe(2);
      expect(screen.getByLabelText("7 days")).toBeChecked();
    });

    it("opened from its URL, the Projects editor's Back replaces it with the Billing tab", async () => {
      const { source, user } = mount("#/analyze/projects");
      await user.click(await screen.findByRole("button", { name: "← Back to the Dashboard" }));

      expect(await screen.findByRole("button", { name: "Edit projects" })).toBeInTheDocument();
      expect(source.entries).toEqual(["#/analyze/dashboard/billing"]);
    });
  });

  it("Back restores the state of the entry before: the view follows the route", async () => {
    const { source } = mount("#/analyze/dashboard/cost-over-time?range=7&period=this-year&f.project=portal");
    await screen.findByRole("group", { name: "Total cost" });
    act(() => source.push("#/analyze/dashboard/cost-over-time?range=90&period=last-month"));
    await waitFor(() => expect(screen.getByLabelText("Last month")).toBeChecked());
    expect(screen.queryByRole("listitem", { name: /^Project:/ })).not.toBeInTheDocument();

    act(() => source.back());

    await waitFor(() => expect(screen.getByLabelText("This year")).toBeChecked());
    expect(screen.getByLabelText("7 days")).toBeChecked();
    expect(screen.getByRole("listitem", { name: "Project: Customer portal" })).toBeInTheDocument();
  });

  describe("fallbacks", () => {
    it("a value outside its enumeration reads as its default (§4.1)", async () => {
      mount("#/analyze/dashboard/cost-over-time?range=14&basis=nope&period=never&bucket=hour&unit=EUR");
      await screen.findByRole("group", { name: "Total cost" });

      expect(screen.getByLabelText("30 days")).toBeChecked();
      for (const label of ["Last 90 days", "Week", "AI Credits", "As of use"]) expect(screen.getByLabelText(label)).toBeChecked();
    });

    it("a selection value not in the loaded data is dropped with a replace, and never asked for (§4.2)", async () => {
      const { source, transport } = mount("#/analyze/dashboard/cost-over-time?f.project=gone,portal");
      await screen.findByRole("group", { name: "Total cost" });

      await waitFor(() => expect(source.current()).toBe("#/analyze/dashboard/cost-over-time?f.project=portal"));
      expect(source.length).toBe(1);
      expect(callsTo(transport.calls, "getCostTimeSeries").every((params) => (params as { ids?: string[] }).ids?.join() === "portal")).toBe(true);
    });

    it("a Billing project not in the projects file and a month not offered fall back to the defaults, dropped from the URL (§4.2)", async () => {
      const { source, transport } = mount("#/analyze/dashboard/billing?project=gone&month=2020-01");
      expect(await screen.findByRole("combobox", { name: "Project" })).toHaveValue("portal");

      expect(screen.getByRole("combobox", { name: "Period" })).toHaveValue("2026-10");
      await waitFor(() => expect(source.current()).toBe("#/analyze/dashboard/billing"));
      expect(source.length).toBe(1);
      expect(callsTo(transport.calls, "getStatement")).toEqual([{ projectId: "portal", period: "2026-10" }]);
    });

    it("a tab the product does not offer shows Overview, with the range and selections kept", async () => {
      mount("#/analyze/dashboard/billing?range=7&f.project=portal", EXTENSION);
      await ready();

      expect(within(views()).getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Overview", "Cost over time", "Compare"]);
      expect(within(views()).getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
      expect(screen.getByLabelText("7 days")).toBeChecked();
      expect(screen.getByRole("listitem", { name: "Project: Customer portal" })).toBeInTheDocument();
    });
  });
});
