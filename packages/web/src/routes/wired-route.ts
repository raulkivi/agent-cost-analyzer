// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { defaultTab, type Route } from "./route.js";

const DEFAULT_SAVINGS = { days: 30, pricing: "as-of-use", simulated: false } as const;

// The one place that says which route fields the shell reads and writes
// today: mode, provider, scenario or session, view, turn, inspector, pane and
// the dashboard tab. The fields it does not wire yet are set to their
// defaults, so the shell ignores them on read and writes the canonical form
// without them. Phase 3 widens this as it extracts each feature:
// - the dashboard's range, basis, list box selections and tab filters (3.4),
// - the savings filters (3.5) and the rollup range (3.3),
// - the replay model, channel and Compare models toggle (3.6), which
//   use-analyze-replay keeps per session until then.
export function wiredRoute(route: Route): Route {
  switch (route.kind) {
    case "dashboard":
      return { kind: "dashboard", range: "30", basis: "preferred", selections: {}, tab: defaultTab(route.tab.id) };
    case "savings":
      return { kind: "savings", savings: { ...DEFAULT_SAVINGS } };
    case "rollup":
      return { ...route, range: "30" };
    case "session":
      return { ...route, replay: { channel: "session-channel", compare: false } };
    default:
      return route;
  }
}
