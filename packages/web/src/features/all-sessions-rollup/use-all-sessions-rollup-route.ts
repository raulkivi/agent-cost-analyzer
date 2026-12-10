// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { DayRange } from "../../routes/route.js";
import { useRouteControl } from "../../routes/route-context.js";
import { rollupRangeOf, withRollupRange } from "./all-sessions-rollup-model.js";

export interface AllSessionsRollupRoute {
  range: DayRange;
  change(range: DayRange): void;
}

// The slice of the route the rollup reads and writes: its date range. A
// change is a replace (route-grammar.md §7: every filter), so Back leaves the
// view and does not step through ranges. Nothing here copies the route into
// state; an out-of-enumeration value was already read as the default (§4.1).
export function useAllSessionsRollupRoute(): AllSessionsRollupRoute {
  const { route, navigate } = useRouteControl();
  return {
    range: rollupRangeOf(route),
    change: (range) => navigate(withRollupRange(route, range), "replace"),
  };
}
