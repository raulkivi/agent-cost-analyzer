// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Task 3.3: the All sessions date range lives in the route (route-grammar.md
// §2, §4.1, §7, §8). The feature alone over an in-memory route and transport.
import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeAuditRollup } from "../../test-support/audit-fixture.js";
import { rollup } from "../../test-support/all-sessions-rollup-expectations.js";
import { renderFeature } from "../../test-support/feature-harness.js";
import { AllSessionsRollup } from "./index.js";

function mount(hash: string, answer = rollup) {
  return renderFeature(() => <AllSessionsRollup onOpenSession={() => undefined} />, { hash, answers: { getAuditRollup: answer } });
}

const queries = (calls: { method: string; params: unknown }[]) => calls.filter((call) => call.method === "getAuditRollup").map((call) => call.params);

describe("all sessions range in the route", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("A feature test must not reach fetch")));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime("2026-10-27T12:00:00.000Z");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([
    ["7", "7 days", { since: "2026-10-20" }],
    ["90", "90 days", { since: "2026-07-29" }],
    ["all", "All time", {}],
  ])("opens a route with range=%s with %s chosen, and asks for that range", async (range, label, query) => {
    const { transport } = mount(`#/analyze/rollup?range=${range}`);
    await screen.findByRole("table", { name: "Sessions" });

    expect(screen.getByLabelText(label)).toBeChecked();
    expect(screen.getByLabelText("30 days")).not.toBeChecked();
    expect(queries(transport.calls)).toEqual([query]);
  });

  it("changing the range replaces the current history entry and keeps the provider", async () => {
    const { source, user } = mount("#/analyze/rollup?provider=pi-agent");
    await screen.findByRole("table", { name: "Sessions" });

    await user.click(screen.getByLabelText("All time"));

    expect(source.current()).toBe("#/analyze/rollup?provider=pi-agent&range=all");
    expect(source.length).toBe(1);
  });

  it("asks for the new range when it changes", async () => {
    const { user, transport } = mount("#/analyze/rollup");
    await screen.findByRole("table", { name: "Sessions" });

    await user.click(screen.getByLabelText("7 days"));

    await waitFor(() => expect(queries(transport.calls)).toHaveLength(2));
    expect(queries(transport.calls)[1]).toEqual({ since: "2026-10-20" });
  });

  it("goes back to the default range without any parameter", async () => {
    const { source, user } = mount("#/analyze/rollup?range=7");
    await screen.findByRole("table", { name: "Sessions" });

    await user.click(screen.getByLabelText("30 days"));

    expect(source.current()).toBe("#/analyze/rollup");
  });

  it("Back restores the range of the entry before: the view follows the route", async () => {
    const { source } = mount("#/analyze/rollup?range=7");
    await screen.findByRole("table", { name: "Sessions" });
    act(() => source.push("#/analyze/rollup?range=90"));
    await waitFor(() => expect(screen.getByLabelText("90 days")).toBeChecked());

    act(() => source.back());

    await waitFor(() => expect(screen.getByLabelText("7 days")).toBeChecked());
  });

  it("uses 30 days for a value outside its enumeration (§4.1)", async () => {
    // The shell writes the canonical form (App.routes.test.tsx); the feature only reads.
    mount("#/analyze/rollup?range=ALL");
    await screen.findByRole("table", { name: "Sessions" });

    expect(screen.getByLabelText("30 days")).toBeChecked();
  });

  it("offers All time on an empty range and writes it to the route as a replace", async () => {
    const { source, user, transport } = mount("#/analyze/rollup?range=7", makeAuditRollup({ sessionCount: 0, sessions: [] }));

    await user.click(await screen.findByRole("button", { name: "Show all time" }));

    expect(source.current()).toBe("#/analyze/rollup?range=all");
    expect(source.length).toBe(1);
    await waitFor(() => expect(queries(transport.calls)).toEqual([{ since: "2026-10-20" }, {}]));
  });
});
