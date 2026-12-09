// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { memoryViewStateStorage } from "../state/view-state-storage.js";
import { LAST_ROUTE_KEY } from "./last-route.js";
import { MemoryRouteSource } from "./memory-route-source.js";
import { parseRoute, routeCapabilitiesFor, type RouteCapabilities } from "./route.js";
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

  it("drops the fields the shell does not wire yet, on read and on write", () => {
    const { source, hook } = setup("#/analyze/dashboard/compare?range=7&unit=USD");
    expect(hook.result.current.route).toStrictEqual(parseRoute("#/analyze/dashboard/compare"));
    expect(source.current()).toBe("#/analyze/dashboard/compare");
    act(() => hook.result.current.navigate(parseRoute("#/analyze/rollup?range=all"), "push"));
    expect(source.current()).toBe("#/analyze/rollup");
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
});
