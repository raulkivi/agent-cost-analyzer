// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { MemoryRouteSource } from "./memory-route-source.js";
import { RouteProvider, useRouteControl } from "./route-context.js";
import { useRoute, type RouteControl } from "./use-route.js";

describe("useRouteControl", () => {
  it("is the route control the shell provides", () => {
    const source = new MemoryRouteSource("#/analyze/session/s1/turn/2");
    let provided: RouteControl | undefined;
    function Shell({ children }: { children: ReactNode }) {
      provided = useRoute(source, { capabilities: null });
      return <RouteProvider control={provided}>{children}</RouteProvider>;
    }

    const { result } = renderHook(() => useRouteControl(), { wrapper: Shell });

    expect(result.current).toBe(provided);
    expect(result.current.route).toMatchObject({ kind: "session", sessionId: "s1", turn: 2 });
  });

  it("throws outside a route provider, so a feature cannot fall back to the address bar", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(() => renderHook(() => useRouteControl())).toThrow(/RouteProvider/);
  });
});
