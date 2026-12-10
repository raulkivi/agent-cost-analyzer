// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { MemoryRouteSource } from "../../routes/memory-route-source.js";
import { RouteProvider } from "../../routes/route-context.js";
import { useRoute } from "../../routes/use-route.js";
import { useSessionToolAuditRoute } from "./use-session-tool-audit-route.js";

// The feature's route slice over an in-memory route, as in every feature test.
function renderOn(hash: string) {
  const source = new MemoryRouteSource(hash);
  function Shell({ children }: { children: ReactNode }) {
    return <RouteProvider control={useRoute(source, { capabilities: null })}>{children}</RouteProvider>;
  }
  return { source, ...renderHook(() => useSessionToolAuditRoute(), { wrapper: Shell }) };
}

describe("useSessionToolAuditRoute", () => {
  it("reads the selected turn of a session route", () => {
    const { result } = renderOn("#/analyze/session/s1/audit/turn/2");

    expect(result.current.turn).toBe(2);
  });

  it("reads turn 0 when the route names no session", () => {
    const { result } = renderOn("#/analyze/audit");

    expect(result.current.turn).toBe(0);
  });

  it("selects a turn in place: a replace, not a new history entry", () => {
    const { source, result } = renderOn("#/analyze/session/s1/audit");

    act(() => result.current.selectTurn(2));

    expect(source.current()).toBe("#/analyze/session/s1/audit/turn/2");
    expect(source.length).toBe(1);
  });

  it("opens a turn's inspector as a new history entry, on that turn", () => {
    const { source, result } = renderOn("#/analyze/session/s1/audit");

    act(() => result.current.inspectTurn(3));

    expect(source.current()).toBe("#/analyze/session/s1/audit/turn/3/inspect");
    expect(source.length).toBe(2);
  });
});
