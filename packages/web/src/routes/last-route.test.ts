// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { memoryViewStateStorage } from "../state/view-state-storage.js";
import { LAST_ROUTE_KEY, rememberRoute, restoreLastRoute } from "./last-route.js";
import { MemoryRouteSource } from "./memory-route-source.js";

function storageWith(value: unknown) {
  const storage = memoryViewStateStorage();
  if (value !== undefined) storage.set(LAST_ROUTE_KEY, value);
  return storage;
}

describe("the stored last route (route-grammar.md §7)", () => {
  it("is stored under lastRoute", () => {
    const storage = memoryViewStateStorage();
    rememberRoute(storage, "#/analyze/session/s1/turn/2");
    expect(storage.get("lastRoute")).toBe("#/analyze/session/s1/turn/2");
  });

  it("restores the stored route, as a replace, when the hash is empty", () => {
    for (const empty of ["", "#", "#/"]) {
      const source = new MemoryRouteSource(empty);
      restoreLastRoute(source, storageWith("#/analyze/session/s1/turn/2"));
      expect(source.current()).toBe("#/analyze/session/s1/turn/2");
      expect(source.length).toBe(1);
    }
  });

  it("leaves a non-empty hash alone: the hash wins", () => {
    const source = new MemoryRouteSource("#/analyze/rollup");
    restoreLastRoute(source, storageWith("#/analyze/session/s1"));
    expect(source.current()).toBe("#/analyze/rollup");
  });

  it("ignores nothing stored, a value that is not a string, and a string that no longer parses to itself", () => {
    for (const stored of [undefined, 42, { hash: "#/analyze" }, "#/analyze?provider=vscode", "#/Analyze", "garbage", ""]) {
      const source = new MemoryRouteSource("");
      restoreLastRoute(source, storageWith(stored));
      expect(source.current()).toBe("");
    }
  });
});
