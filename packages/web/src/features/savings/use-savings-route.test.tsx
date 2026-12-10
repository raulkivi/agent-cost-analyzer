// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { MemoryRouteSource } from "../../routes/memory-route-source.js";
import { RouteProvider } from "../../routes/route-context.js";
import { useRoute } from "../../routes/use-route.js";
import { useSavingsRoute, type SavingsRouteOptions } from "./use-savings-route.js";

const PROVIDERS = ["vscode", "pi-agent"];

// The feature's route slice over an in-memory route, as in every feature test.
function renderOn(hash: string, initial: SavingsRouteOptions = { providerIds: PROVIDERS, copilotOnly: false }) {
  const source = new MemoryRouteSource(hash);
  function Shell({ children }: { children: ReactNode }) {
    return <RouteProvider control={useRoute(source, { capabilities: null })}>{children}</RouteProvider>;
  }
  return { source, ...renderHook((options: SavingsRouteOptions) => useSavingsRoute(options), { wrapper: Shell, initialProps: initial }) };
}

describe("useSavingsRoute", () => {
  it("reads the filters of the Savings view", () => {
    const { result } = renderOn("#/analyze/savings?days=7&only=pi-agent&pricing=today&sim=1");

    expect(result.current.values).toEqual({ days: 7, provider: "pi-agent", pricing: "today", includeSimulated: true });
  });

  it("reads the filters of the dashboard's Savings tab", () => {
    const { result } = renderOn("#/analyze/dashboard/savings?days=90");

    expect(result.current.values).toEqual({ days: 90, provider: "", pricing: "as-of-use", includeSimulated: false });
  });

  it("changes a filter in place: a replace, not a new history entry (§7)", () => {
    const { source, result } = renderOn("#/analyze/savings");

    act(() => result.current.change({ days: 7, provider: "pi-agent", pricing: "today", includeSimulated: true }));

    expect(source.current()).toBe("#/analyze/savings?pricing=today&days=7&only=pi-agent&sim=1");
    expect(source.length).toBe(1);
    expect(result.current.values.days).toBe(7);
  });

  it("changes a filter of the dashboard's Savings tab in place, staying on the dashboard", () => {
    const { source, result } = renderOn("#/analyze/dashboard/savings");

    act(() => result.current.change({ days: 90, provider: "", pricing: "as-of-use", includeSimulated: false }));

    expect(source.current()).toBe("#/analyze/dashboard/savings?days=90");
    expect(source.length).toBe(1);
  });

  it("writes back to the defaults without any parameter", () => {
    const { source, result } = renderOn("#/analyze/savings?days=7");

    act(() => result.current.change({ days: 30, provider: "", pricing: "as-of-use", includeSimulated: false }));

    expect(source.current()).toBe("#/analyze/savings");
  });

  it("drops an `only` that no provider offers, as a replace (§4.2), and reads all providers meanwhile", () => {
    const { source, result } = renderOn("#/analyze/savings?only=gone&days=7");

    expect(source.current()).toBe("#/analyze/savings?days=7");
    expect(source.length).toBe(1);
    expect(result.current.values.provider).toBe("");
  });

  it("keeps `only` until the providers are loaded, then checks it", () => {
    const { source, result, rerender } = renderOn("#/analyze/savings?only=gone", { providerIds: [], copilotOnly: false });

    expect(source.current()).toBe("#/analyze/savings?only=gone");

    rerender({ providerIds: PROVIDERS, copilotOnly: false });

    expect(source.current()).toBe("#/analyze/savings");
    expect(result.current.values.provider).toBe("");
  });

  it("drops `only` where the host has no Provider filter", () => {
    const { source } = renderOn("#/analyze/savings?only=vscode", { providerIds: PROVIDERS, copilotOnly: true });

    expect(source.current()).toBe("#/analyze/savings");
  });
});
