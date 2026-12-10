// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { formatRoute, MAX_HASH_LENGTH, type Route } from "./route.js";

// The one place that says which route fields the shell reads and writes
// today: mode, provider, scenario or session, view, turn, inspector, pane,
// the savings filters (the Savings view's, and the dashboard's Savings tab)
// and the whole dashboard: tab, range, basis, list box selections, each tab's
// filters and Billing's project and month (3.4). The fields it does not wire
// yet are set to their defaults, so the shell ignores them on read and writes
// the canonical form without them. Phase 3 widens this as it extracts each feature:
// - the rollup range (3.3),
// - the replay model, channel and Compare models toggle (3.6), which
//   use-analyze-replay keeps per session until then.
export function wiredRoute(route: Route): Route {
  switch (route.kind) {
    case "dashboard":
      // Route-grammar.md §4.2, last row: selections that would take the
      // address past its limit are left out of it (the dashboard holds them),
      // so the rest of the route still parses. Unchanged routes keep their
      // identity, which tells the dashboard nothing was left out.
      return formatRoute(route).length <= MAX_HASH_LENGTH ? route : { ...route, selections: {} };
    case "rollup":
      return { ...route, range: "30" };
    case "session":
      return { ...route, replay: { channel: "session-channel", compare: false } };
    default:
      return route;
  }
}
