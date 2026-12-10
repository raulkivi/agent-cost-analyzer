// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HostEventName } from "@agent-cost-analyzer/domain";
import { resetApiTransport, setApiTransport } from "../api-client/current-transport.js";
import type { Route } from "../routes/route.js";
import type { Mode } from "../routes/shell-view.js";
import { useHostEvents, type HostEventActions } from "./use-host-events.js";

let listeners: Map<HostEventName, (payload: unknown) => void>;
let subscriptions: HostEventName[];
let unsubscribed: HostEventName[];

beforeEach(() => {
  listeners = new Map();
  subscriptions = [];
  unsubscribed = [];
  setApiTransport({
    call: () => Promise.reject(new Error("no calls expected")),
    onEvent: (name, handler) => {
      subscriptions.push(name);
      listeners.set(name, handler);
      return () => unsubscribed.push(name);
    },
  });
});

afterEach(() => resetApiTransport());

function send(name: HostEventName, payload?: unknown): void {
  listeners.get(name)!(payload);
}

function actionsFor(mode: Mode, route: Route = { kind: "analyze", provider: "vscode", view: "turns" }) {
  return {
    currentRoute: vi.fn(() => route),
    mode,
    leaveMode: vi.fn(),
    changeMode: vi.fn(),
    exportAdvice: vi.fn(),
    selectSession: vi.fn(),
  } satisfies HostEventActions;
}

describe("useHostEvents", () => {
  it("subscribes once to each event, whatever the renders, and unsubscribes on unmount", () => {
    const { rerender, unmount } = renderHook(({ actions }) => useHostEvents(actions), { initialProps: { actions: actionsFor("analyze") } });
    rerender({ actions: actionsFor("learn") });
    expect(subscriptions).toEqual(["selectSession", "openLearn"]);
    unmount();
    expect(unsubscribed.sort()).toEqual(["openLearn", "selectSession"]);
  });

  it("hands selectSession to the latest render's actions, leaving the mode it no longer shows", () => {
    const first = actionsFor("analyze");
    const latest = actionsFor("learn");
    const { rerender } = renderHook(({ actions }) => useHostEvents(actions), { initialProps: { actions: first } });
    rerender({ actions: latest });
    send("selectSession", { sessionId: "s1" });
    expect(first.selectSession).not.toHaveBeenCalled();
    expect(latest.leaveMode).toHaveBeenCalledTimes(1);
    expect(latest.selectSession).toHaveBeenCalledWith({ sessionId: "s1" });
  });

  it("stays in the mode that the event names", () => {
    const actions = actionsFor("learn");
    renderHook(() => useHostEvents(actions));
    send("selectSession", { sessionId: "scenario-1", mode: "learn" });
    expect(actions.leaveMode).not.toHaveBeenCalled();
    expect(actions.selectSession).toHaveBeenCalledWith({ sessionId: "scenario-1", mode: "learn" });
  });

  it("opens the advice dialog for an Analyze session only", () => {
    const actions = actionsFor("analyze");
    renderHook(() => useHostEvents(actions));
    send("selectSession", { sessionId: "s1", adviceDialog: true });
    expect(actions.exportAdvice).toHaveBeenCalledWith("s1");
    send("selectSession", { sessionId: "scenario-1", mode: "learn", adviceDialog: true });
    expect(actions.exportAdvice).toHaveBeenCalledTimes(1);
  });

  it("ignores a payload that is not a session selection", () => {
    const actions = actionsFor("analyze");
    renderHook(() => useHostEvents(actions));
    send("selectSession", { sessionId: "" });
    send("selectSession", "s1");
    expect(actions.selectSession).not.toHaveBeenCalled();
    expect(actions.leaveMode).not.toHaveBeenCalled();
  });

  it("goes to Learn from an Analyze route, reading the route the source holds now", () => {
    const actions = actionsFor("analyze", { kind: "rollup", provider: "vscode", range: "30" });
    renderHook(() => useHostEvents(actions));
    send("openLearn");
    expect(actions.currentRoute).toHaveBeenCalled();
    expect(actions.changeMode).toHaveBeenCalledWith("learn");
  });

  it("leaves a Learn route, the list or a scenario, as it is", () => {
    for (const route of [{ kind: "learn" }, { kind: "scenario", scenarioId: "x", turn: 0, pane: "explanation" }] as Route[]) {
      const actions = actionsFor("analyze", route);
      const { unmount } = renderHook(() => useHostEvents(actions));
      send("openLearn");
      expect(actions.changeMode).not.toHaveBeenCalled();
      unmount();
    }
  });
});
