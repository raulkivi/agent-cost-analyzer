// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { defaultTab, type AnalyzePane, type DashboardTabId, type Inspector, type LearnPane, type Route, type SessionView } from "./route.js";

// The view state the shell shows for a route, and the routes its controls
// navigate to. Pure: route-grammar.md §8 maps today's state to these fields.

export type Mode = "learn" | "analyze";
export type CenterView = "turns" | "session-audit" | "rollup" | "dashboard" | "savings";
export type RightTab = AnalyzePane | LearnPane;
export type SessionRoute = Extract<Route, { kind: "session" }>;
export type DashboardRoute = Extract<Route, { kind: "dashboard" }>;

export interface ShellView {
  mode: Mode;
  centerView: CenterView;
  // The log source an Analyze route names (Turns, Tool audit, All sessions).
  provider?: string;
  sessionId?: string;
  scenarioId?: string;
  turn: number;
  pane: RightTab;
  inspector: Inspector;
  dashboardTab: DashboardTabId;
  editingProjects: boolean;
}

const sessionViewOf = (view: SessionView): CenterView => (view === "audit" ? "session-audit" : "turns");

export function shellViewOf(route: Route): ShellView {
  const base = { turn: 0, pane: "explanation", inspector: "none", dashboardTab: "overview", editingProjects: false } as const;
  switch (route.kind) {
    case "learn":
      return { ...base, mode: "learn", centerView: "turns" };
    case "scenario":
      return { ...base, mode: "learn", centerView: "turns", scenarioId: route.scenarioId, turn: route.turn, pane: route.pane };
    case "analyze":
      return { ...base, mode: "analyze", centerView: sessionViewOf(route.view), provider: route.provider };
    case "session":
      return {
        ...base,
        mode: "analyze",
        centerView: sessionViewOf(route.view),
        provider: route.provider,
        sessionId: route.sessionId,
        turn: route.turn,
        pane: route.pane,
        inspector: route.inspector,
      };
    case "rollup":
      return { ...base, mode: "analyze", centerView: "rollup", provider: route.provider };
    case "dashboard":
      return { ...base, mode: "analyze", centerView: "dashboard", dashboardTab: route.tab.id };
    case "savings":
      return { ...base, mode: "analyze", centerView: "savings" };
    case "projects":
      return { ...base, mode: "analyze", centerView: "dashboard", editingProjects: true };
  }
}

const DEFAULT_DASHBOARD: Pick<DashboardRoute, "range" | "basis" | "selections"> = { range: "30", basis: "preferred", selections: {} };

// A dashboard tab with its default filters, on the range, basis and list box
// selections of `from` (switching tabs keeps them, route-grammar.md §8), else
// on the default dashboard.
export function dashboardRoute(tab: DashboardTabId = "overview", from: Pick<DashboardRoute, "range" | "basis" | "selections"> = DEFAULT_DASHBOARD): DashboardRoute {
  const { range, basis, selections } = from;
  return { kind: "dashboard", range, basis, selections, tab: defaultTab(tab) };
}

export function modeRoute(mode: Mode, provider: string): Route {
  return mode === "learn" ? { kind: "learn" } : { kind: "analyze", provider, view: "turns" };
}

export function sessionRoute(provider: string, sessionId: string, view: SessionView = "turns", pane: AnalyzePane = "explanation"): SessionRoute {
  return {
    kind: "session",
    provider,
    sessionId,
    view,
    turn: 0,
    inspector: "none",
    pane,
    replay: { channel: "session-channel", compare: false },
  };
}

export function scenarioRoute(scenarioId: string): Route {
  return { kind: "scenario", scenarioId, turn: 0, pane: "explanation" };
}

export function withTurn(route: Route, turn: number): Route {
  return route.kind === "session" || route.kind === "scenario" ? { ...route, turn } : route;
}

export function withPane(route: Route, pane: RightTab): Route {
  if (route.kind === "session" && pane !== "vendors") return { ...route, pane };
  if (route.kind === "scenario" && (pane === "explanation" || pane === "vendors")) return { ...route, pane };
  return route;
}

export function withInspector(route: Route, inspector: Inspector): Route {
  return route.kind === "session" ? { ...route, inspector } : route;
}

export interface CenterViewContext {
  current: Route;
  // The provider an Analyze route opened from here names.
  provider: string;
  // The session open before the view left Turns or Tool audit: shell memory,
  // not part of the route (route-grammar.md §7).
  lastSession?: SessionRoute | null;
}

export function centerViewRoute(view: CenterView, { current, provider, lastSession }: CenterViewContext): Route {
  switch (view) {
    case "turns":
    case "session-audit": {
      const sessionView: SessionView = view === "session-audit" ? "audit" : "turns";
      if (current.kind === "session") return { ...current, view: sessionView, inspector: "none" };
      if (lastSession && lastSession.provider === provider) return { ...lastSession, view: sessionView, inspector: "none" };
      return { kind: "analyze", provider, view: sessionView };
    }
    case "rollup":
      return { kind: "rollup", provider, range: "30" };
    case "dashboard":
      return dashboardRoute();
    case "savings":
      return { kind: "savings", savings: { days: 30, pricing: "as-of-use", simulated: false } };
  }
}

// The header's provider choice: a route that names a provider names the new
// one (an open session belongs to the old one, so it closes); the dashboard,
// Savings and the Projects editor read every provider and stay as they are.
export function providerRoute(current: Route, provider: string): Route {
  switch (current.kind) {
    case "analyze":
    case "rollup":
      return { ...current, provider };
    case "session":
      return { kind: "analyze", provider, view: current.view };
    default:
      return current;
  }
}

export interface SelectSessionRequest {
  sessionId: string;
  mode?: Mode;
  tab?: AnalyzePane;
  view?: "turns" | "session-audit";
}

// The host's selectSession event (rpc.ts), route-grammar.md §7: a scenario in
// Learn, else a session whose view is the one asked for, or Tool audit when
// that is the current view, else Turns.
export function selectSessionRoute(request: SelectSessionRequest, current: Route, provider: string): Route {
  if (request.mode === "learn") return scenarioRoute(request.sessionId);
  const inAudit = (current.kind === "session" || current.kind === "analyze") && current.view === "audit";
  const view: SessionView = request.view ? (request.view === "session-audit" ? "audit" : "turns") : inAudit ? "audit" : "turns";
  return sessionRoute(provider, request.sessionId, view, request.tab ?? "explanation");
}
