// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useEffect } from "react";
import type { SavingsFilterValues } from "../../components/savings/SavingsTab.js";
import { useRouteControl } from "../../routes/route-context.js";
import { routeFiltersOf, savingsFiltersOf, tabValuesOf, withoutUnofferedProvider, withSavingsFilters } from "./savings-model.js";

export interface SavingsRouteOptions {
  // The log sources the Provider filter offers; empty until they are loaded.
  providerIds: readonly string[];
  // The extension reads Copilot sessions only and has no Provider filter.
  copilotOnly: boolean;
}

export interface SavingsRoute {
  values: SavingsFilterValues;
  change(next: SavingsFilterValues): void;
}

// The slice of the route the Savings tab reads and writes: its four filters.
// Every write goes through the route control's navigate as a replace
// (route-grammar.md §7: every filter), and nothing here copies the route into
// state, so a change always acts on the route the latest render showed. An
// `only` no provider offers is corrected by a guarded effect (§4.2); until
// that lands the render already reads all providers, so no request names it.
export function useSavingsRoute({ providerIds, copilotOnly }: SavingsRouteOptions): SavingsRoute {
  const { route, navigate, correct } = useRouteControl();
  const written = savingsFiltersOf(route);
  const filters = withoutUnofferedProvider(written, providerIds, copilotOnly);

  useEffect(() => {
    if (filters !== written) correct(withSavingsFilters(route, filters));
  }, [route, written, filters, correct]);

  return {
    values: tabValuesOf(filters),
    change: (next) => navigate(withSavingsFilters(route, routeFiltersOf(next)), "replace"),
  };
}
