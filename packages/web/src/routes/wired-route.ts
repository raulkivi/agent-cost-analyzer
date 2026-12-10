// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { defaultTab, type Route } from "./route.js";

// The one place that says which route fields the shell reads and writes
// today: mode, provider, scenario or session, view, turn, inspector, pane,
// the dashboard tab, the savings filters (the Savings view's, and the
// dashboard's Savings tab), the rollup range and the replay model, channel
// and Compare models toggle. The fields it does not wire
// yet are set to their defaults, so the shell ignores them on read and writes
// the canonical form without them. Phase 3 widens this as it extracts each
// feature:
// - the dashboard's range, basis, list box selections and tab filters (3.4).
export function wiredRoute(route: Route): Route {
  switch (route.kind) {
    case "dashboard":
      return { kind: "dashboard", range: "30", basis: "preferred", selections: {}, tab: route.tab.id === "savings" ? route.tab : defaultTab(route.tab.id) };
    default:
      return route;
  }
}
