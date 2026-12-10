// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { parseRoute } from "../../routes/route.js";
import { savingsFiltersOf, tabValuesOf, routeFiltersOf, withSavingsFilters, withoutUnofferedProvider } from "./savings-model.js";

const route = parseRoute;

describe("savingsFiltersOf", () => {
  it("reads the filters of the Savings view", () => {
    expect(savingsFiltersOf(route("#/analyze/savings?days=7&only=pi-agent&pricing=today&sim=1"))).toEqual({ days: 7, only: "pi-agent", pricing: "today", simulated: true });
  });

  it("reads the filters of the dashboard's Savings tab", () => {
    expect(savingsFiltersOf(route("#/analyze/dashboard/savings?days=90"))).toEqual({ days: 90, pricing: "as-of-use", simulated: false });
  });

  it("falls back to the defaults on a route that carries none", () => {
    expect(savingsFiltersOf(route("#/analyze/dashboard/billing"))).toEqual({ days: 30, pricing: "as-of-use", simulated: false });
    expect(savingsFiltersOf(route("#/learn"))).toEqual({ days: 30, pricing: "as-of-use", simulated: false });
  });

  it("uses the default for a value outside its enumeration (§4.1)", () => {
    expect(savingsFiltersOf(route("#/analyze/savings?days=14&pricing=never&sim=2")).days).toBe(30);
    expect(savingsFiltersOf(route("#/analyze/savings?days=14&pricing=never&sim=2"))).toMatchObject({ pricing: "as-of-use", simulated: false });
  });
});

describe("withSavingsFilters", () => {
  const filters = { days: 7, only: "pi-agent", pricing: "today", simulated: true } as const;

  it("puts the filters on the Savings view", () => {
    expect(withSavingsFilters(route("#/analyze/savings"), filters)).toEqual({ kind: "savings", savings: filters });
  });

  it("puts the filters on the dashboard's Savings tab and keeps the rest of the dashboard route", () => {
    expect(withSavingsFilters(route("#/analyze/dashboard/savings"), filters)).toMatchObject({ kind: "dashboard", tab: { id: "savings", savings: filters } });
  });

  it("leaves every other route as it is", () => {
    for (const hash of ["#/analyze/dashboard/billing", "#/analyze/rollup", "#/learn"]) {
      expect(withSavingsFilters(route(hash), filters)).toEqual(route(hash));
    }
  });
});

describe("the tab's values and the route's filters", () => {
  it("map the provider filter to an empty string for all providers, and the simulated flag to includeSimulated", () => {
    expect(tabValuesOf({ days: 7, pricing: "today", simulated: true })).toEqual({ days: 7, provider: "", pricing: "today", includeSimulated: true });
    expect(tabValuesOf({ days: 30, only: "pi-agent", pricing: "as-of-use", simulated: false })).toMatchObject({ provider: "pi-agent" });
  });

  it("map back, writing no `only` for all providers", () => {
    expect(routeFiltersOf({ days: 90, provider: "", pricing: "today", includeSimulated: true })).toEqual({ days: 90, pricing: "today", simulated: true });
    expect(routeFiltersOf({ days: 90, provider: "pi-agent", pricing: "today", includeSimulated: false })).toEqual({ days: 90, only: "pi-agent", pricing: "today", simulated: false });
  });
});

describe("withoutUnofferedProvider (§4.2: `only` not among the providers means all providers)", () => {
  const filters = { days: 30, only: "gone", pricing: "as-of-use", simulated: false } as const;

  it("drops an `only` that no provider offers", () => {
    expect(withoutUnofferedProvider(filters, ["vscode", "pi-agent"], false)).toEqual({ days: 30, pricing: "as-of-use", simulated: false });
  });

  it("keeps an offered `only`", () => {
    expect(withoutUnofferedProvider({ ...filters, only: "pi-agent" }, ["vscode", "pi-agent"], false)).toMatchObject({ only: "pi-agent" });
  });

  it("waits while the providers are not loaded", () => {
    expect(withoutUnofferedProvider(filters, [], false)).toMatchObject({ only: "gone" });
  });

  it("drops `only` where the host has no Provider filter", () => {
    expect(withoutUnofferedProvider({ ...filters, only: "vscode" }, ["vscode"], true)).not.toHaveProperty("only");
  });

  it("returns the same object when nothing changes", () => {
    const same = { days: 30, pricing: "as-of-use", simulated: false } as const;
    expect(withoutUnofferedProvider(same, ["vscode"], false)).toBe(same);
  });
});
