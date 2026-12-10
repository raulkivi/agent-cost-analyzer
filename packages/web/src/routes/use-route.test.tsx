// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useEffect, useLayoutEffect } from "react";
import { act, render, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { memoryViewStateStorage } from "../state/view-state-storage.js";
import { LAST_ROUTE_KEY } from "./last-route.js";
import { MemoryRouteSource } from "./memory-route-source.js";
import { parseRoute, routeCapabilitiesFor, type Route, type RouteCapabilities } from "./route.js";
import { useRoute } from "./use-route.js";

const STANDALONE = routeCapabilitiesFor({ costAnalysis: true, projectsAndBilling: true, savingsReport: true, sessionReplay: true, vendorSimulation: true });
const EXTENSION = routeCapabilitiesFor({ costAnalysis: true, projectsAndBilling: false, savingsReport: true, sessionReplay: true, vendorSimulation: true });

function setup(initial: string, capabilities: RouteCapabilities | null = STANDALONE, stored?: unknown) {
  const source = new MemoryRouteSource(initial);
  const storage = memoryViewStateStorage();
  if (stored !== undefined) storage.set(LAST_ROUTE_KEY, stored);
  const hook = renderHook((caps: RouteCapabilities | null) => useRoute(source, { capabilities: caps, lastRoute: storage }), {
    initialProps: capabilities,
  });
  return { source, storage, hook };
}

describe("useRoute", () => {
  it("reads the route from the source and follows Back and Forward", () => {
    const { source, hook } = setup("#/analyze");
    expect(hook.result.current.route).toStrictEqual(parseRoute("#/analyze"));
    act(() => hook.result.current.navigate(parseRoute("#/analyze/rollup"), "push"));
    expect(hook.result.current.route.kind).toBe("rollup");
    act(() => source.back());
    expect(hook.result.current.route.kind).toBe("analyze");
    act(() => source.forward());
    expect(hook.result.current.route.kind).toBe("rollup");
  });

  it("writes the canonical string, pushes or replaces as asked, and never writes the current route again", () => {
    const { source, hook } = setup("#/learn");
    act(() => hook.result.current.navigate(parseRoute("#/analyze?provider=vscode"), "push"));
    expect(source.entries).toEqual(["#/learn", "#/analyze"]);
    act(() => hook.result.current.navigate(parseRoute("#/analyze"), "push"));
    act(() => hook.result.current.navigate(parseRoute("#/analyze"), "replace"));
    expect(source.entries).toEqual(["#/learn", "#/analyze"]);
    act(() => hook.result.current.navigate(parseRoute("#/analyze/audit"), "replace"));
    expect(source.entries).toEqual(["#/learn", "#/analyze/audit"]);
  });

  it("keeps the dashboard's fields, on read and on write", () => {
    const { source, hook } = setup("#/analyze/dashboard/compare?range=7&unit=USD");
    expect(hook.result.current.route).toStrictEqual(parseRoute("#/analyze/dashboard/compare?range=7&unit=USD"));
    expect(source.current()).toBe("#/analyze/dashboard/compare?range=7&unit=USD");
  });

  it("writes the rollup range, which the shell wires (task 3.3)", () => {
    const { source, hook } = setup("#/analyze/rollup?range=7");
    expect(source.current()).toBe("#/analyze/rollup?range=7");
    act(() => hook.result.current.navigate(parseRoute("#/analyze/rollup?range=all"), "push"));
    expect(source.current()).toBe("#/analyze/rollup?range=all");
  });

  it("changes nothing until the product profile settles, then replaces a route the host lacks with its normalized form", () => {
    const { source, hook } = setup("#/analyze/dashboard/billing?provider=x", null);
    expect(source.entries).toEqual(["#/analyze/dashboard/billing?provider=x"]);
    hook.rerender(EXTENSION);
    expect(source.entries).toEqual(["#/analyze/dashboard"]);
  });

  it("makes the empty hash the canonical default once the profile settles", () => {
    const { source, hook } = setup("", null);
    expect(hook.result.current.route).toStrictEqual({ kind: "learn" });
    hook.rerender(STANDALONE);
    expect(source.entries).toEqual(["#/learn"]);
  });

  it("restores the stored last route only when the hash is empty, and stores each committed route", () => {
    const restored = setup("", null, "#/analyze/session/s1/turn/2");
    expect(restored.source.entries).toEqual(["#/analyze/session/s1/turn/2"]);
    expect(restored.hook.result.current.route.kind).toBe("session");

    const hashWins = setup("#/analyze/rollup", STANDALONE, "#/analyze/session/s1/turn/2");
    expect(hashWins.source.current()).toBe("#/analyze/rollup");
    expect(hashWins.storage.get(LAST_ROUTE_KEY)).toBe("#/analyze/rollup");
    act(() => hashWins.hook.result.current.navigate(parseRoute("#/analyze/dashboard"), "push"));
    expect(hashWins.storage.get(LAST_ROUTE_KEY)).toBe("#/analyze/dashboard");

    const garbage = setup("", STANDALONE, "#/analyze?provider=vscode&junk");
    expect(garbage.source.entries).toEqual(["#/learn"]);
  });

  it("stores nothing before the profile settles", () => {
    const { storage } = setup("#/analyze/rollup", null);
    expect(storage.get(LAST_ROUTE_KEY)).toBeUndefined();
  });

  it("leaveTo goes Back when the shell pushed this entry from that parent, else replaces", () => {
    const { source, hook } = setup("#/analyze/session/s1");
    act(() => hook.result.current.navigate(parseRoute("#/analyze/session/s1/inspect"), "push"));
    expect(source.length).toBe(2);
    act(() => hook.result.current.leaveTo(parseRoute("#/analyze/session/s1")));
    expect(source.entries).toEqual(["#/analyze/session/s1", "#/analyze/session/s1/inspect"]);
    expect(source.current()).toBe("#/analyze/session/s1");

    const opened = setup("#/analyze/session/s1/inspect");
    act(() => opened.hook.result.current.leaveTo(parseRoute("#/analyze/session/s1")));
    expect(opened.source.entries).toEqual(["#/analyze/session/s1"]);
  });

  it("correct replaces with the host-normalized route", () => {
    const { source, hook } = setup("#/analyze/session/s1", EXTENSION);
    act(() => hook.result.current.correct(parseRoute("#/analyze/projects")));
    expect(source.entries).toEqual(["#/analyze/dashboard"]);
  });

  // React runs a render's passive effects before it renders the next update,
  // so a click that lands between a commit and its effects (the product
  // profile answering just as the user clicks) is handled before them. A
  // layout effect stands in for that click here: it runs at the same point.
  describe("an effect of an older render that runs after a push", () => {
    it("does not normalize the pushed route away", () => {
      const source = new MemoryRouteSource("");
      function Shell({ capabilities }: { capabilities: RouteCapabilities | null }) {
        useRoute(source, { capabilities });
        useLayoutEffect(() => {
          if (capabilities) source.push("#/analyze");
        }, [capabilities]);
        return null;
      }
      const view = render(<Shell capabilities={null} />);
      view.rerender(<Shell capabilities={STANDALONE} />);
      expect(source.entries).toEqual(["", "#/analyze"]);
    });

    it("drops a correction computed for the route it replaced", () => {
      const source = new MemoryRouteSource("#/analyze");
      function Shell({ fallback }: { fallback: Route | null }) {
        const control = useRoute(source, { capabilities: STANDALONE });
        useLayoutEffect(() => {
          if (fallback) source.push("#/analyze/rollup");
        }, [fallback]);
        // A fallback for the route this render shows, as the shell's are.
        useEffect(() => {
          if (fallback && control.hash === "#/analyze") control.correct(fallback);
        }, [fallback, control]);
        return null;
      }
      const view = render(<Shell fallback={null} />);
      view.rerender(<Shell fallback={parseRoute("#/learn")} />);
      expect(source.entries).toEqual(["#/analyze", "#/analyze/rollup"]);
    });
  });

  it("exposes whether the source can go back, and goes back one entry", () => {
    const { source, hook } = setup("#/learn");
    expect(hook.result.current.canGoBack).toBe(false);
    act(() => hook.result.current.navigate(parseRoute("#/analyze"), "push"));
    act(() => hook.result.current.navigate(parseRoute("#/analyze/audit"), "replace"));
    expect(hook.result.current.canGoBack).toBe(true);
    act(() => hook.result.current.back());
    expect(source.current()).toBe("#/learn");
    expect(hook.result.current.hash).toBe("#/learn");
    expect(hook.result.current.canGoBack).toBe(false);
  });

  it("a source without canGoBack never can", () => {
    const source = { ...new MemoryRouteSource("#/learn"), current: () => "#/learn", push() {}, replace() {}, back() {}, subscribe: () => () => {} };
    const hook = renderHook(() => useRoute(source, { capabilities: null }));
    expect(hook.result.current.canGoBack).toBe(false);
  });
});
