// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { formatRoute, MAX_HASH_LENGTH, type Route } from "./route.js";

// The one place that says which route fields the shell reads and writes
// today: mode, provider, scenario or session, view, turn, inspector, pane,
// the savings filters (the Savings view's, and the dashboard's Savings tab),
// the rollup range, the replay model, channel and Compare models toggle, and
// the whole dashboard: tab, range, basis, list box selections, each tab's
// filters and Billing's project and month. Every route field is wired now;
// the one thing it still drops is a dashboard selection set too long for the
// address.
export function wiredRoute(route: Route): Route {
  switch (route.kind) {
    case "dashboard":
      // Route-grammar.md §4.2, last row: selections that would take the
      // address past its limit are left out of it (the dashboard holds them),
      // so the rest of the route still parses. Unchanged routes keep their
      // identity, which tells the dashboard nothing was left out.
      return formatRoute(route).length <= MAX_HASH_LENGTH ? route : { ...route, selections: {} };
    default:
      return route;
  }
}
