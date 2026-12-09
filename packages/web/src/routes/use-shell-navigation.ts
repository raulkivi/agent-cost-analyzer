// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useEffect, useRef } from "react";
import type { DashboardTabId } from "./route.js";
import {
  centerViewRoute,
  dashboardRoute,
  modeRoute,
  providerRoute,
  scenarioRoute,
  selectSessionRoute,
  sessionRoute,
  shellViewOf,
  withInspector,
  withPane,
  withTurn,
  type CenterView,
  type Mode,
  type RightTab,
  type SelectSessionRequest,
  type SessionRoute,
  type ShellView,
} from "./shell-view.js";
import type { RouteControl } from "./use-route.js";

export interface ShellNavigation {
  view: ShellView;
  // The provider an Analyze route opened from here names.
  provider: string;
  setMode(mode: Mode): void;
  setCenterView(view: CenterView): void;
  // A session or scenario picked in the list, in the current mode and view.
  openListItem(id: string): void;
  openSession(providerId: string, sessionId: string): void;
  openSessionAudit(sessionId: string): void;
  selectSession(request: SelectSessionRequest): void;
  changeProvider(id: string): void;
  selectTurn(turn: number): void;
  setPane(pane: RightTab): void;
  openInspector(inspector: "turn" | "prompt", turn?: number): void;
  closeInspector(): void;
  setDashboardTab(tab: DashboardTabId, reason: "select" | "reset"): void;
  setEditingProjects(editing: boolean): void;
}

// What each of the shell's controls does to the route, with route-grammar.md
// §7's history rule: what the user would call a new page pushes, a selection
// or setting within one replaces.
export function useShellNavigation(control: Pick<RouteControl, "route" | "navigate" | "leaveTo">, activeProviderId: string): ShellNavigation {
  const { route, navigate, leaveTo } = control;
  const view = shellViewOf(route);
  const provider = view.provider ?? activeProviderId;
  // The session to reopen when the view goes back to Turns or Tool audit;
  // Learn forgets it, as switching mode always closed the session.
  const lastSession = useRef<SessionRoute | null>(null);
  useEffect(() => {
    if (route.kind === "session") lastSession.current = route;
    else if (view.mode === "learn") lastSession.current = null;
  }, [route, view.mode]);

  return {
    view,
    provider,
    setMode: (mode) => navigate(modeRoute(mode, provider), "push"),
    setCenterView: (next) => navigate(centerViewRoute(next, { current: route, provider, lastSession: lastSession.current }), "push"),
    openListItem: (id) =>
      navigate(view.mode === "learn" ? scenarioRoute(id) : sessionRoute(provider, id, view.centerView === "session-audit" ? "audit" : "turns"), "push"),
    openSession: (providerId, sessionId) => navigate(sessionRoute(providerId, sessionId), "push"),
    openSessionAudit: (sessionId) => navigate(sessionRoute(provider, sessionId, "audit"), "push"),
    selectSession: (request) => navigate(selectSessionRoute(request, route, provider), "push"),
    changeProvider: (id) => navigate(providerRoute(route, id), "push"),
    selectTurn: (turn) => navigate(withTurn(route, turn), "replace"),
    setPane: (pane) => navigate(withPane(route, pane), "replace"),
    openInspector: (inspector, turn) => navigate(withInspector(turn === undefined ? route : withTurn(route, turn), inspector), "push"),
    closeInspector: () => leaveTo(withInspector(route, "none")),
    setDashboardTab: (tab, reason) => navigate(dashboardRoute(tab), reason === "reset" ? "replace" : "push"),
    setEditingProjects: (editing) => (editing ? navigate({ kind: "projects" }, "push") : leaveTo(dashboardRoute("billing"))),
  };
}
