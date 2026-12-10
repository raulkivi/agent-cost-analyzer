// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { DayRange, Route } from "../../routes/route.js";

// The pure rules between the route's `range` (route-grammar.md §2, §8) and
// the rollup's date range choice.

const DEFAULT_RANGE: DayRange = "30";

// The range a route carries: a rollup route's, else the default.
export function rollupRangeOf(route: Route): DayRange {
  return route.kind === "rollup" ? route.range : DEFAULT_RANGE;
}

// The same route with another range; a route that has none is returned as it is.
export function withRollupRange(route: Route, range: DayRange): Route {
  return route.kind === "rollup" ? { ...route, range } : route;
}
