// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Task 3.5: the Savings tab's filters live in the route (route-grammar.md
// §2, §4.2, §7, §8). The feature alone over an in-memory route and transport.
import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderFeature } from "../../test-support/feature-harness.js";
import { makeSavingsReport, SAVINGS_FIXTURE_NOW } from "../../test-support/savings-fixture.js";
import { sampleInsightsDataset } from "../../test-support/insights-fixture.js";
import { SavingsFeature } from "./index.js";

const PROVIDERS = [
  { id: "vscode", label: "VS Code" },
  { id: "pi-agent", label: "pi" },
];

function mount(hash: string, { copilotOnly = false, providers = PROVIDERS } = {}) {
  const feature = renderFeature(
    () => <SavingsFeature providers={providers} copilotOnly={copilotOnly} openSessionLabel="Open in Analyze" onOpenSession={() => undefined} />,
    { hash, answers: { getSavingsReport: makeSavingsReport(), getInsights: sampleInsightsDataset() } },
  );
  return feature;
}

const reportCalls = (calls: { method: string; params: unknown }[]) => calls.filter((call) => call.method === "getSavingsReport").map((call) => call.params);

describe("savings filters in the route", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("A feature test must not reach fetch")));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(SAVINGS_FIXTURE_NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("opens a route with filters with them selected, and asks for that report", async () => {
    const { transport } = mount("#/analyze/dashboard/savings?pricing=today&days=7&only=pi-agent&sim=1");
    await screen.findByText("Savings report ready");

    expect(screen.getByRole("combobox", { name: "Window" })).toHaveValue("7");
    expect(screen.getByRole("combobox", { name: "Provider" })).toHaveValue("pi-agent");
    expect(screen.getByRole("combobox", { name: "Prices" })).toHaveValue("today");
    expect(screen.getByRole("checkbox", { name: "Include simulated" })).toBeChecked();
    expect(reportCalls(transport.calls)).toEqual([{ since: "2026-11-06", provider: "pi-agent", pricing: "today", includeSimulated: true }]);
  });

  it("reads the Savings view of the extension the same way", async () => {
    mount("#/analyze/savings?days=90", { copilotOnly: true });
    await screen.findByText("Savings report ready");

    expect(screen.getByRole("combobox", { name: "Window" })).toHaveValue("90");
  });

  it.each([
    ["#/analyze/dashboard/savings"],
    ["#/analyze/savings"],
  ])("changing a filter replaces the current history entry (%s)", async (hash) => {
    const { source, user } = mount(hash);
    await screen.findByText("Savings report ready");

    await user.selectOptions(screen.getByRole("combobox", { name: "Window" }), "7");
    await user.selectOptions(screen.getByRole("combobox", { name: "Provider" }), "pi-agent");
    await user.selectOptions(screen.getByRole("combobox", { name: "Prices" }), "today");
    await user.click(screen.getByRole("checkbox", { name: "Include simulated" }));

    expect(source.current()).toBe(`${hash}?pricing=today&days=7&only=pi-agent&sim=1`);
    expect(source.length).toBe(1);
  });

  it("asks for the new report when a filter changes", async () => {
    const { user, transport } = mount("#/analyze/dashboard/savings");
    await screen.findByText("Savings report ready");

    await user.selectOptions(screen.getByRole("combobox", { name: "Window" }), "90");

    await waitFor(() => expect(reportCalls(transport.calls)).toHaveLength(2));
    expect(reportCalls(transport.calls)[1]).toEqual({ since: "2026-08-15", pricing: "as-of-use", includeSimulated: false });
  });

  it("goes back to the default of a filter without any parameter", async () => {
    const { source, user } = mount("#/analyze/dashboard/savings?days=7");
    await screen.findByText("Savings report ready");

    await user.selectOptions(screen.getByRole("combobox", { name: "Window" }), "30");

    expect(source.current()).toBe("#/analyze/dashboard/savings");
  });

  it("Back restores the filters of the entry before: the view follows the route", async () => {
    const { source } = mount("#/analyze/dashboard/savings?days=7");
    await screen.findByText("Savings report ready");
    act(() => source.push("#/analyze/dashboard/savings?days=90"));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Window" })).toHaveValue("90"));

    act(() => source.back());

    await waitFor(() => expect(screen.getByRole("combobox", { name: "Window" })).toHaveValue("7"));
  });

  it("uses the default for a value outside its enumeration (§4.1)", async () => {
    // The shell writes the canonical form (use-route.test.tsx, App.routes.test.tsx); the feature only reads.
    mount("#/analyze/dashboard/savings?days=14&pricing=never&sim=2");
    await screen.findByText("Savings report ready");

    expect(screen.getByRole("combobox", { name: "Window" })).toHaveValue("30");
    expect(screen.getByRole("combobox", { name: "Prices" })).toHaveValue("as-of-use");
    expect(screen.getByRole("checkbox", { name: "Include simulated" })).not.toBeChecked();
  });

  it("shows all providers and drops `only` when no provider offers it (§4.2), never asking for it", async () => {
    const { source, transport } = mount("#/analyze/dashboard/savings?only=gone&days=7");
    await screen.findByText("Savings report ready");

    expect(screen.getByRole("combobox", { name: "Provider" })).toHaveValue("");
    await waitFor(() => expect(source.current()).toBe("#/analyze/dashboard/savings?days=7"));
    expect(source.length).toBe(1);
    expect(reportCalls(transport.calls)).toEqual([{ since: "2026-11-06", pricing: "as-of-use", includeSimulated: false }]);
  });

  it("drops `only` in the extension, which reads Copilot sessions only", async () => {
    const { source, transport } = mount("#/analyze/savings?only=pi-agent", { copilotOnly: true });
    await screen.findByText("Savings report ready");

    await waitFor(() => expect(source.current()).toBe("#/analyze/savings"));
    expect(reportCalls(transport.calls)[0]).not.toHaveProperty("provider");
  });

  it("adds the simulated flag to the filters already in the route", async () => {
    const { source, user } = mount("#/analyze/dashboard/savings?days=7");
    await screen.findByText("Savings report ready");

    await user.click(screen.getByRole("checkbox", { name: "Include simulated" }));

    expect(source.current()).toBe("#/analyze/dashboard/savings?days=7&sim=1");
  });
});
