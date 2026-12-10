// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useRouteControl } from "../../routes/route-context.js";
import { shellViewOf, withInspector, withTurn } from "../../routes/shell-view.js";

// The slice of the route the tool audit reads and writes. Every write goes
// through the route control's navigate, with route-grammar.md §7's history
// rule: selecting a turn is a replace, opening its inspector a push. Nothing
// here copies the route into state.
export interface SessionToolAuditRoute {
  turn: number;
  selectTurn(turn: number): void;
  // Selects the turn and opens its inspector in one route change.
  inspectTurn(turn: number): void;
}

export function useSessionToolAuditRoute(): SessionToolAuditRoute {
  const { route, navigate } = useRouteControl();
  return {
    turn: shellViewOf(route).turn,
    selectTurn: (turn) => navigate(withTurn(route, turn), "replace"),
    inspectTurn: (turn) => navigate(withInspector(withTurn(route, turn), "turn"), "push"),
  };
}
