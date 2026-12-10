// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useRouteControl } from "../../routes/route-context.js";
import { shellViewOf, withInspector, withPane, withTurn, type Mode, type RightTab } from "../../routes/shell-view.js";

// The slice of the route the turns view reads and writes. Every write goes
// through the route control's navigate, with route-grammar.md §7's history
// rule: a turn or pane is a replace, an inspector a push. Nothing here
// copies the route into state, so a click always acts on the route the
// latest render showed.
export interface SessionTurnsRoute {
  mode: Mode;
  turn: number;
  // The pane the route names; shownPane() says which one is on screen.
  pane: RightTab;
  selectTurn(turn: number): void;
  setPane(pane: RightTab): void;
  openInspector(inspector: "turn" | "prompt"): void;
}

export function useSessionTurnsRoute(): SessionTurnsRoute {
  const { route, navigate } = useRouteControl();
  const { mode, turn, pane } = shellViewOf(route);
  return {
    mode,
    turn,
    pane,
    selectTurn: (next) => navigate(withTurn(route, next), "replace"),
    setPane: (next) => navigate(withPane(route, next), "replace"),
    openInspector: (inspector) => navigate(withInspector(route, inspector), "push"),
  };
}
