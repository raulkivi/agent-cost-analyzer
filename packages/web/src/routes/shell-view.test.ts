// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { formatRoute, parseRoute, type Route } from "./route.js";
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
} from "./shell-view.js";

const at = (hash: string) => parseRoute(hash);
const hashOf = (route: Route) => formatRoute(route);

describe("shellViewOf: the view state a route stands for", () => {
  it("reads Learn routes", () => {
    expect(shellViewOf(at("#/learn"))).toMatchObject({ mode: "learn", turn: 0, pane: "explanation", inspector: "none" });
    expect(shellViewOf(at("#/learn/scenario/clear/turn/2?pane=vendors"))).toMatchObject({
      mode: "learn",
      scenarioId: "clear",
      turn: 2,
      pane: "vendors",
    });
  });

  it("reads Analyze routes and their center view", () => {
    expect(shellViewOf(at("#/analyze?provider=pi-agent"))).toMatchObject({ mode: "analyze", centerView: "turns", provider: "pi-agent" });
    expect(shellViewOf(at("#/analyze/audit"))).toMatchObject({ centerView: "session-audit", provider: "vscode" });
    expect(shellViewOf(at("#/analyze/session/s1/audit/turn/2/inspect?pane=tools"))).toMatchObject({
      centerView: "session-audit",
      sessionId: "s1",
      turn: 2,
      inspector: "turn",
      pane: "tools",
    });
    expect(shellViewOf(at("#/analyze/rollup"))).toMatchObject({ centerView: "rollup", provider: "vscode" });
    expect(shellViewOf(at("#/analyze/dashboard/compare"))).toMatchObject({ centerView: "dashboard", dashboardTab: "compare", editingProjects: false });
    expect(shellViewOf(at("#/analyze/savings"))).toMatchObject({ centerView: "savings" });
    expect(shellViewOf(at("#/analyze/projects"))).toMatchObject({ centerView: "dashboard", editingProjects: true });
    expect(shellViewOf(at("#/analyze/dashboard")).provider).toBeUndefined();
  });
});

describe("route builders for the shell's navigation", () => {
  it("modeRoute: Learn's list, or Analyze's turns view of the provider", () => {
    expect(hashOf(modeRoute("learn", "vscode"))).toBe("#/learn");
    expect(hashOf(modeRoute("analyze", "claude-code"))).toBe("#/analyze?provider=claude-code");
  });

  it("sessionRoute and scenarioRoute open at turn 0 with the default pane", () => {
    expect(hashOf(sessionRoute("vscode", "s1"))).toBe("#/analyze/session/s1");
    expect(hashOf(sessionRoute("pi-agent", "s1", "audit", "tools"))).toBe("#/analyze/session/s1/audit?provider=pi-agent&pane=tools");
    expect(hashOf(scenarioRoute("clear"))).toBe("#/learn/scenario/clear");
  });

  it("withTurn, withPane and withInspector change only that field, and only on routes that have it", () => {
    const session = at("#/analyze/session/s1/turn/2");
    expect(hashOf(withTurn(session, 4))).toBe("#/analyze/session/s1/turn/4");
    expect(hashOf(withTurn(at("#/learn/scenario/clear"), 1))).toBe("#/learn/scenario/clear/turn/1");
    expect(hashOf(withPane(session, "tools"))).toBe("#/analyze/session/s1/turn/2?pane=tools");
    expect(hashOf(withPane(at("#/learn/scenario/clear"), "vendors"))).toBe("#/learn/scenario/clear?pane=vendors");
    expect(hashOf(withPane(at("#/learn/scenario/clear"), "tools"))).toBe("#/learn/scenario/clear");
    expect(hashOf(withInspector(session, "prompt"))).toBe("#/analyze/session/s1/turn/2/prompt");
    expect(withTurn(at("#/analyze"), 3)).toStrictEqual(at("#/analyze"));
    expect(withInspector(at("#/analyze/rollup"), "turn")).toStrictEqual(at("#/analyze/rollup"));
  });

  it("centerViewRoute: Turns and Tool audit keep the open session, or reopen the one held in memory", () => {
    const session = at("#/analyze/session/s1/turn/2/inspect?pane=tools");
    expect(hashOf(centerViewRoute("session-audit", { current: session, provider: "vscode" }))).toBe("#/analyze/session/s1/audit/turn/2?pane=tools");
    const remembered = at("#/analyze/session/s1/turn/2?provider=pi-agent") as Extract<Route, { kind: "session" }>;
    expect(hashOf(centerViewRoute("turns", { current: at("#/analyze/dashboard"), provider: "pi-agent", lastSession: remembered }))).toBe(
      "#/analyze/session/s1/turn/2?provider=pi-agent",
    );
    // Another provider's session is not reopened.
    expect(hashOf(centerViewRoute("turns", { current: at("#/analyze/dashboard"), provider: "vscode", lastSession: remembered }))).toBe("#/analyze");
    expect(hashOf(centerViewRoute("session-audit", { current: at("#/analyze/rollup"), provider: "vscode" }))).toBe("#/analyze/audit");
  });

  it("centerViewRoute: All sessions, Dashboard and Savings", () => {
    const current = at("#/analyze/session/s1?provider=pi-agent");
    expect(hashOf(centerViewRoute("rollup", { current, provider: "pi-agent" }))).toBe("#/analyze/rollup?provider=pi-agent");
    expect(hashOf(centerViewRoute("dashboard", { current, provider: "pi-agent" }))).toBe("#/analyze/dashboard");
    expect(hashOf(centerViewRoute("savings", { current, provider: "pi-agent" }))).toBe("#/analyze/savings");
  });

  // Task 3.4: the dashboard's state is in the route, so a tab can keep it.
  it("dashboardRoute: a tab with its default filters, on the default dashboard or on the range, basis and selections given", () => {
    expect(hashOf(dashboardRoute())).toBe("#/analyze/dashboard");
    expect(hashOf(dashboardRoute("billing"))).toBe("#/analyze/dashboard/billing");
    const from = at("#/analyze/dashboard/cost-over-time?range=7&basis=billed&period=this-year&scale=own&f.project=portal");
    expect(from.kind).toBe("dashboard");
    if (from.kind !== "dashboard") return;
    expect(hashOf(dashboardRoute("compare", from))).toBe("#/analyze/dashboard/compare?range=7&basis=billed&f.project=portal");
    expect(dashboardRoute("compare", from)).toMatchObject({ tab: { id: "compare", group: "auto", versus: "previous" } });
    expect(hashOf(dashboardRoute("savings", from))).toBe("#/analyze/dashboard/savings?range=7&basis=billed&f.project=portal");
  });

  it("providerRoute: a route that names a provider names the new one; a session closes; others stay", () => {
    expect(hashOf(providerRoute(at("#/analyze/session/s1/audit/turn/2"), "pi-agent"))).toBe("#/analyze/audit?provider=pi-agent");
    expect(hashOf(providerRoute(at("#/analyze"), "pi-agent"))).toBe("#/analyze?provider=pi-agent");
    expect(hashOf(providerRoute(at("#/analyze/rollup"), "pi-agent"))).toBe("#/analyze/rollup?provider=pi-agent");
    expect(hashOf(providerRoute(at("#/analyze/dashboard/compare"), "pi-agent"))).toBe("#/analyze/dashboard/compare");
  });

  it("selectSessionRoute maps the host's selectSession event (§7)", () => {
    const learn = at("#/learn");
    expect(hashOf(selectSessionRoute({ sessionId: "clear", mode: "learn" }, learn, "vscode"))).toBe("#/learn/scenario/clear");
    expect(hashOf(selectSessionRoute({ sessionId: "s1" }, learn, "vscode"))).toBe("#/analyze/session/s1");
    expect(hashOf(selectSessionRoute({ sessionId: "s1", tab: "tools", view: "session-audit" }, learn, "vscode"))).toBe(
      "#/analyze/session/s1/audit?pane=tools",
    );
    // Absent view keeps today's rule: a session audit stays, anything else gives the turns.
    expect(hashOf(selectSessionRoute({ sessionId: "s2" }, at("#/analyze/session/s1/audit"), "vscode"))).toBe("#/analyze/session/s2/audit");
    expect(hashOf(selectSessionRoute({ sessionId: "s2" }, at("#/analyze/audit"), "vscode"))).toBe("#/analyze/session/s2/audit");
    expect(hashOf(selectSessionRoute({ sessionId: "s2" }, at("#/analyze/rollup"), "vscode"))).toBe("#/analyze/session/s2");
    expect(hashOf(selectSessionRoute({ sessionId: "s2", view: "turns" }, at("#/analyze/audit"), "vscode"))).toBe("#/analyze/session/s2");
  });
});
