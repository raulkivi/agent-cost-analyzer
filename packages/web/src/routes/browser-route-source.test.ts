// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import { browserRouteSource } from "./browser-route-source.js";

// Against jsdom's own location and history: each test starts on a fresh entry
// with no hash.
describe("browserRouteSource", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", window.location.pathname);
  });
  afterEach(() => {
    window.history.replaceState(null, "", window.location.pathname);
  });

  it("reads the address bar's hash", () => {
    const source = browserRouteSource(window);
    expect(source.current()).toBe("");
    window.history.replaceState(null, "", "#/analyze");
    expect(source.current()).toBe("#/analyze");
  });

  it("push adds a history entry and keeps the path; replace does not add one", () => {
    const source = browserRouteSource(window);
    const length = window.history.length;
    const path = window.location.pathname;
    source.push("#/analyze");
    expect(window.history.length).toBe(length + 1);
    expect(window.location.hash).toBe("#/analyze");
    expect(window.location.pathname).toBe(path);
    source.replace("#/analyze/audit");
    expect(window.history.length).toBe(length + 1);
    expect(source.current()).toBe("#/analyze/audit");
  });

  it("tells listeners about its own push and replace", () => {
    const source = browserRouteSource(window);
    const listener = vi.fn();
    const unsubscribe = source.subscribe(listener);
    source.push("#/analyze");
    source.replace("#/analyze/rollup");
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it("tells listeners once when the user edits the hash (hashchange), and not after unsubscribe", async () => {
    const source = browserRouteSource(window);
    const listener = vi.fn();
    const unsubscribe = source.subscribe(listener);
    window.location.hash = "#/analyze/dashboard";
    await waitFor(() => expect(listener).toHaveBeenCalledTimes(1));
    expect(source.current()).toBe("#/analyze/dashboard");
    // jsdom may fire popstate as well as hashchange: still one call per change.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    window.location.hash = "#/learn";
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("back returns to the previous entry and tells listeners", async () => {
    const source = browserRouteSource(window);
    source.replace("#/learn");
    source.push("#/analyze");
    const listener = vi.fn();
    const unsubscribe = source.subscribe(listener);
    source.back();
    await waitFor(() => expect(source.current()).toBe("#/learn"));
    await waitFor(() => expect(listener).toHaveBeenCalledTimes(1));
    unsubscribe();
  });

  it("has no canGoBack: the browser's own Back button does that, so its host asks for no control", () => {
    expect(browserRouteSource(window).canGoBack).toBeUndefined();
  });
});
