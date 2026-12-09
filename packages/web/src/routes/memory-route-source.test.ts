// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it, vi } from "vitest";
import { MemoryRouteSource } from "./memory-route-source.js";

describe("MemoryRouteSource", () => {
  it("starts at the hash it is given, with one entry", () => {
    const source = new MemoryRouteSource("#/analyze");
    expect(source.current()).toBe("#/analyze");
    expect(source.length).toBe(1);
    expect(new MemoryRouteSource().current()).toBe("");
  });

  it("push adds an entry and drops the forward entries", () => {
    const source = new MemoryRouteSource("#/learn");
    source.push("#/analyze");
    source.push("#/analyze/rollup");
    source.back();
    source.push("#/analyze/dashboard");
    expect(source.entries).toEqual(["#/learn", "#/analyze", "#/analyze/dashboard"]);
    expect(source.current()).toBe("#/analyze/dashboard");
  });

  it("replace changes the current entry only", () => {
    const source = new MemoryRouteSource("#/learn");
    source.push("#/analyze");
    source.replace("#/analyze/audit");
    expect(source.entries).toEqual(["#/learn", "#/analyze/audit"]);
    expect(source.length).toBe(2);
  });

  it("back and forward move through the entries and stop at either end", () => {
    const source = new MemoryRouteSource("#/learn");
    source.push("#/analyze");
    source.back();
    expect(source.current()).toBe("#/learn");
    source.back();
    expect(source.current()).toBe("#/learn");
    source.forward();
    expect(source.current()).toBe("#/analyze");
    source.forward();
    expect(source.current()).toBe("#/analyze");
  });

  it("calls listeners after every change of current(), and not after a no-op move or once unsubscribed", () => {
    const source = new MemoryRouteSource("#/learn");
    const listener = vi.fn();
    const unsubscribe = source.subscribe(listener);
    source.push("#/analyze");
    source.replace("#/analyze/audit");
    source.back();
    source.forward();
    source.forward();
    expect(listener).toHaveBeenCalledTimes(4);
    unsubscribe();
    source.back();
    expect(listener).toHaveBeenCalledTimes(4);
  });
});
