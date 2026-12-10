// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { formatRoute, parseRoute, type Route } from "../../routes/route.js";
import { sampleInsightsDataset } from "../../test-support/insights-fixture.js";
import {
  billingMonthOf,
  billingProjectOf,
  compareGroupOf,
  correctedDashboard,
  costFiltersOf,
  costFilterStateOf,
  dashboardOf,
  fieldValuesOf,
  heldSelectionsFor,
  routeSelectionsOf,
  selectionHistoryOf,
  withBasis,
  withRange,
  withSelections,
} from "./dashboard-model.js";

const at = (hash: string) => dashboardOf(parseRoute(hash));
const hashOf = (route: Route) => formatRoute(route);
const MONTHS = ["2026-11", "2026-10", "2026-09"];
const facts = (overrides: Partial<Parameters<typeof correctedDashboard>[1]> = {}) => ({ fieldValues: fieldValuesOf(sampleInsightsDataset()), projectIds: ["portal"], months: MONTHS, ...overrides });

describe("dashboard model: the route's slice and its writes", () => {
  it("dashboardOf: the dashboard route itself, and the default dashboard for any other route", () => {
    const route = parseRoute("#/analyze/dashboard/compare?range=7");
    expect(dashboardOf(route)).toBe(route);
    expect(hashOf(dashboardOf(parseRoute("#/analyze/projects")))).toBe("#/analyze/dashboard");
  });

  it("withRange starts over (§7): Overview, Preferred, nothing selected", () => {
    expect(hashOf(withRange("90"))).toBe("#/analyze/dashboard?range=90");
    expect(withRange("30")).toEqual(dashboardOf(parseRoute("#/analyze/dashboard")));
  });

  it("withBasis and withSelections keep the tab and its filters", () => {
    const route = at("#/analyze/dashboard/cost-over-time?period=this-year&f.model=claude");
    expect(hashOf(withBasis(route, "priced"))).toBe("#/analyze/dashboard/cost-over-time?basis=priced&period=this-year&f.model=claude");
    expect(hashOf(withSelections(route, { project: ["portal"], model: [] }))).toBe("#/analyze/dashboard/cost-over-time?period=this-year&f.project=portal");
  });

  it("routeSelectionsOf keeps the route's fields only, in the order chosen, and drops empty ones", () => {
    expect(routeSelectionsOf({ model: ["b", "a"], color: ["red"], tool: [] })).toEqual({ model: ["b", "a"] });
  });
});

describe("dashboard model: the tabs' controls", () => {
  it("maps the route's cost filters to the filter row and back", () => {
    const state = costFilterStateOf({ period: "this-year", unit: "USD", pricing: "today" }, "day");
    expect(state).toEqual({ preset: "this-year", bucket: "day", unit: "USD", pricing: "today" });
    expect(costFiltersOf(state)).toEqual({ period: "this-year", unit: "USD", pricing: "today" });
  });

  it("compareGroupOf: auto is repository when no project and at least one repository is selected, else project (§2)", () => {
    expect(compareGroupOf("auto", {})).toBe("project");
    expect(compareGroupOf("auto", { repository: ["r1"] })).toBe("repository");
    expect(compareGroupOf("auto", { repository: ["r1"], project: ["p1"] })).toBe("project");
    expect(compareGroupOf("repository", { project: ["p1"] })).toBe("repository");
  });

  it("billingProjectOf: the route's project, else the single selected project, else the first (§2)", () => {
    const projects = [{ id: "portal" }, { id: "billing" }];
    expect(billingProjectOf("billing", projects, {})).toBe("billing");
    expect(billingProjectOf(undefined, projects, { project: ["billing"] })).toBe("billing");
    expect(billingProjectOf(undefined, projects, { project: ["billing", "portal"] })).toBe("portal");
    expect(billingProjectOf(undefined, projects, { project: ["gone"] })).toBe("portal");
    expect(billingProjectOf("gone", projects, {})).toBe("portal");
    expect(billingProjectOf(undefined, [], {})).toBe("");
  });

  it("billingMonthOf: the route's month when offered, else the last ended month (§2, §4.2)", () => {
    expect(billingMonthOf("2026-09", MONTHS)).toBe("2026-09");
    expect(billingMonthOf(undefined, MONTHS)).toBe("2026-10");
    expect(billingMonthOf("2020-01", MONTHS)).toBe("2026-10");
    expect(billingMonthOf(undefined, ["2026-11"])).toBe("2026-11");
  });
});

describe("dashboard model: semantic fallbacks (§4.2)", () => {
  it("drops a selection value that is not in the loaded dataset, and a field left empty", () => {
    const route = at("#/analyze/dashboard?f.project=gone,portal&f.model=nope&f.provider=cc");
    expect(hashOf(correctedDashboard(route, facts()))).toBe("#/analyze/dashboard?f.project=portal&f.provider=cc");
  });

  it("drops a Billing project not in the projects file and a month not among the offered ones", () => {
    expect(hashOf(correctedDashboard(at("#/analyze/dashboard/billing?project=gone&month=2020-01"), facts()))).toBe("#/analyze/dashboard/billing");
    expect(hashOf(correctedDashboard(at("#/analyze/dashboard/billing?project=portal&month=2026-09"), facts()))).toBe("#/analyze/dashboard/billing?project=portal&month=2026-09");
  });

  it("tells nothing before the data is loaded, except the month, which needs none", () => {
    const route = at("#/analyze/dashboard/billing?project=gone&month=2020-01&f.project=gone");
    expect(hashOf(correctedDashboard(route, facts({ fieldValues: null, projectIds: null })))).toBe("#/analyze/dashboard/billing?project=gone&f.project=gone");
  });

  it("returns the same route when nothing needs correcting", () => {
    const route = at("#/analyze/dashboard/billing?project=portal&f.project=portal");
    expect(correctedDashboard(route, facts())).toBe(route);
  });
});

describe("dashboard model: what the route cannot hold", () => {
  const long = Array.from({ length: 120 }, (_, index) => `${"s".repeat(80)}-${index}`);

  it("heldSelectionsFor: the selections a write drops for length, keyed by the route it writes", () => {
    const next = withSelections(at("#/analyze/dashboard?range=7"), { session: long });
    const held = heldSelectionsFor(next);
    expect(held).toEqual({ key: "#/analyze/dashboard?range=7", selections: { session: long } });
    expect(heldSelectionsFor(withSelections(next, { session: ["a"] }))).toBeNull();
  });

  it("selectionHistoryOf: the dashboard's own Back history while it still belongs to the range and the selections shown", () => {
    const trail = { range: "30" as const, past: [{}], present: { project: ["portal"] } };
    expect(selectionHistoryOf(trail, "30", { project: ["portal"] })).toEqual({ past: [{}], present: { project: ["portal"] } });
    expect(selectionHistoryOf(trail, "7", { project: ["portal"] })).toEqual({ past: [], present: { project: ["portal"] } });
    expect(selectionHistoryOf(trail, "30", { project: ["other"] })).toEqual({ past: [], present: { project: ["other"] } });
    expect(selectionHistoryOf(null, "30", {})).toEqual({ past: [], present: {} });
  });
});

