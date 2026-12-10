// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useRouteControl } from "../../routes/route-context.js";
import { shellViewOf, withInspector } from "../../routes/shell-view.js";
import type { Inspector } from "../../routes/route.js";

// The slice of the route the inspectors read and write: which one is open
// and for which turn. Closing goes through leaveTo, so Back and close each
// take one step whether the inspector was pushed or reached by a link
// (route-grammar.md §7). Nothing here copies the route into state.
export interface InspectorsRoute {
  inspector: Inspector;
  turn: number;
  close(): void;
}

export function useInspectorsRoute(): InspectorsRoute {
  const { route, leaveTo } = useRouteControl();
  const { inspector, turn } = shellViewOf(route);
  return { inspector, turn, close: () => leaveTo(withInspector(route, "none")) };
}
