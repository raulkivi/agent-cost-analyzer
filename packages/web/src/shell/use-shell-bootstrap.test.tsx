// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProductProfile } from "@agent-cost-analyzer/domain";
import { resetApiTransport, setApiTransport } from "../api-client/current-transport.js";
import { InMemoryTransport, type InMemoryAnswers } from "../api-client/in-memory-transport.js";
import type { PerformanceMarks } from "../lib/performance-marks.js";
import { MemoryRouteSource } from "../routes/memory-route-source.js";
import { FALLBACK_FEATURES } from "./fallback-features.js";
import { useShellBootstrap } from "./use-shell-bootstrap.js";

const status = { providers: [{ id: "vscode", label: "VS Code" }], activeProviderId: "vscode" };
const health = { status: "ok", version: "1.2.3" };
const simulating = { displayName: "AI Credits Analyzer", features: { ...FALLBACK_FEATURES, vendorSimulation: true } } as ProductProfile;

function install(answers: InMemoryAnswers): InMemoryTransport {
  const transport = new InMemoryTransport(answers);
  setApiTransport(transport);
  return transport;
}

function bootstrap(options: { routeSource?: MemoryRouteSource } = {}) {
  const marks = { mark: vi.fn<PerformanceMarks["mark"]>(), read: () => ({}) } satisfies PerformanceMarks;
  const onError = vi.fn<(message: string) => void>();
  const hook = renderHook(() => useShellBootstrap({ ...options, performanceMarks: marks, onError }));
  return { ...hook, marks, onError };
}

afterEach(() => resetApiTransport());

describe("useShellBootstrap", () => {
  it("asks for the providers, the product profile and the server's health, in that order", async () => {
    const transport = install({ getLogProviderStatus: status, getProductProfile: simulating, getHealth: health, listVendorProfiles: [] });
    const { result } = bootstrap();
    expect(transport.calls.map((call) => call.method)).toEqual(["getLogProviderStatus", "getProductProfile", "getHealth"]);
    await waitFor(() => expect(result.current.health).toEqual(health));
    expect(result.current.logProviders.status).toBe("ready");
  });

  it("marks first-render on mount, before any answer", () => {
    install({ getLogProviderStatus: status, getProductProfile: simulating, getHealth: health });
    const { marks, result } = bootstrap();
    expect(marks.mark.mock.calls).toEqual([["first-render"]]);
    expect(result.current.profileSettled).toBe(false);
    expect(result.current.features).toEqual(FALLBACK_FEATURES);
  });

  it("loads the vendor profiles once the profile offers the simulation", async () => {
    const transport = install({ getLogProviderStatus: status, getProductProfile: simulating, getHealth: health, listVendorProfiles: [] });
    const { result } = bootstrap();
    await waitFor(() => expect(result.current.profileSettled).toBe(true));
    expect(result.current.productProfile).toEqual(simulating);
    expect(result.current.features.vendorSimulation).toBe(true);
    await waitFor(() => expect(transport.calls.map((call) => call.method)).toContain("listVendorProfiles"));
    expect(transport.calls.filter((call) => call.method === "listVendorProfiles")).toHaveLength(1);
  });

  it("keeps the fallback features without reporting an error when the profile fails", async () => {
    const transport = install({
      getLogProviderStatus: status,
      getProductProfile: () => Promise.reject(new Error("no profile")),
      getHealth: health,
    });
    const { result, onError } = bootstrap();
    await waitFor(() => expect(result.current.profileSettled).toBe(true));
    expect(result.current.productProfile).toBeNull();
    expect(result.current.features).toEqual(FALLBACK_FEATURES);
    expect(onError).not.toHaveBeenCalled();
    expect(transport.calls.map((call) => call.method)).not.toContain("listVendorProfiles");
  });

  it("reports a failed health check", async () => {
    install({ getLogProviderStatus: status, getProductProfile: simulating, getHealth: () => Promise.reject(new Error("status 503")), listVendorProfiles: [] });
    const { onError } = bootstrap();
    await waitFor(() => expect(onError).toHaveBeenCalledWith("status 503"));
  });

  it("reads the route from the given source, else from one of its own", () => {
    install({ getLogProviderStatus: status, getProductProfile: simulating, getHealth: health, listVendorProfiles: [] });
    const { result } = bootstrap({ routeSource: new MemoryRouteSource("#/learn") });
    expect(result.current.nav.view.mode).toBe("learn");
    expect(bootstrap().result.current.route.hash).toBe("");
  });

  it("reads the source's newest route, not the one of its last render", () => {
    install({ getLogProviderStatus: status, getProductProfile: simulating, getHealth: health, listVendorProfiles: [] });
    const source = new MemoryRouteSource("#/learn");
    const { result } = bootstrap({ routeSource: source });
    const read = result.current.currentRoute;
    source.push("#/analyze/vscode");
    expect(read().kind).toBe("analyze");
  });
});
