// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { MemoryRouteSource } from "../../routes/memory-route-source.js";
import { RouteProvider } from "../../routes/route-context.js";
import { useRoute } from "../../routes/use-route.js";
import { useSessionTurnsRoute } from "./use-session-turns-route.js";

// The feature's route slice over an in-memory route, as in every feature test.
function renderOn(hash: string) {
  const source = new MemoryRouteSource(hash);
  function Shell({ children }: { children: ReactNode }) {
    return <RouteProvider control={useRoute(source, { capabilities: null })}>{children}</RouteProvider>;
  }
  return { source, ...renderHook(() => useSessionTurnsRoute(), { wrapper: Shell }) };
}

describe("useSessionTurnsRoute", () => {
  it("reads the mode, turn and pane of a session route", () => {
    const { result } = renderOn("#/analyze/session/s1/turn/2?pane=tools");

    expect(result.current).toMatchObject({ mode: "analyze", turn: 2, pane: "tools" });
  });

  it("reads a scenario route as Learn", () => {
    const { result } = renderOn("#/learn/scenario/cache-basics/turn/1?pane=vendors");

    expect(result.current).toMatchObject({ mode: "learn", turn: 1, pane: "vendors" });
  });

  it("reads turn 0 and the Explanation pane when the route names no session", () => {
    const { result } = renderOn("#/analyze");

    expect(result.current).toMatchObject({ mode: "analyze", turn: 0, pane: "explanation" });
  });

  it("selects a turn in place: a replace, not a new history entry", () => {
    const { source, result } = renderOn("#/analyze/session/s1");

    act(() => result.current.selectTurn(2));

    expect(source.current()).toBe("#/analyze/session/s1/turn/2");
    expect(source.length).toBe(1);
    expect(result.current.turn).toBe(2);
  });

  it("changes the pane in place", () => {
    const { source, result } = renderOn("#/analyze/session/s1/turn/2");

    act(() => result.current.setPane("system-prompt"));

    expect(source.current()).toBe("#/analyze/session/s1/turn/2?pane=system-prompt");
    expect(source.length).toBe(1);
  });

  it("opens an inspector as a new history entry", () => {
    const { source, result } = renderOn("#/analyze/session/s1/turn/2");

    act(() => result.current.openInspector("turn"));

    expect(source.entries).toEqual(["#/analyze/session/s1/turn/2", "#/analyze/session/s1/turn/2/inspect"]);
  });
});
