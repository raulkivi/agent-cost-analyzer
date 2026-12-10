// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { SavingsFilterValues } from "../../components/savings/SavingsTab.js";
import { defaultTab, type Route, type SavingsFilters } from "../../routes/route.js";

// The pure rules between the route's savings filters (route-grammar.md §2,
// §8) and the Savings tab's own values.

const DEFAULT_FILTERS = (defaultTab("savings") as { savings: SavingsFilters }).savings;

// The filters a route carries: the Savings view's, or the Savings tab of the
// dashboard. Any other route carries none, which reads as the defaults.
export function savingsFiltersOf(route: Route): SavingsFilters {
  if (route.kind === "savings") return route.savings;
  if (route.kind === "dashboard" && route.tab.id === "savings") return route.tab.savings;
  return DEFAULT_FILTERS;
}

// The same route with other filters; a route that has none is returned as it is.
export function withSavingsFilters(route: Route, savings: SavingsFilters): Route {
  if (route.kind === "savings") return { ...route, savings };
  if (route.kind === "dashboard" && route.tab.id === "savings") return { ...route, tab: { id: "savings", savings } };
  return route;
}

export function tabValuesOf({ days, only, pricing, simulated }: SavingsFilters): SavingsFilterValues {
  return { days, provider: only ?? "", pricing, includeSimulated: simulated };
}

export function routeFiltersOf({ days, provider, pricing, includeSimulated }: SavingsFilterValues): SavingsFilters {
  return { days, ...(provider === "" ? {} : { only: provider }), pricing, simulated: includeSimulated };
}

// §4.2: an `only` that is not among the providers means all providers. Until
// the providers are loaded nothing can be told, so `only` stays; a host
// without the Provider filter (the extension reads Copilot only) has no use for it.
export function withoutUnofferedProvider(filters: SavingsFilters, providerIds: readonly string[], copilotOnly: boolean): SavingsFilters {
  const { only, ...rest } = filters;
  if (only === undefined) return filters;
  if (copilotOnly) return rest;
  if (providerIds.length === 0 || providerIds.includes(only)) return filters;
  return rest;
}
