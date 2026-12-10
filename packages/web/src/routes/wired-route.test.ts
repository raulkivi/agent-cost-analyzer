// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { formatRoute, MAX_HASH_LENGTH, parseRoute } from "./route.js";
import { wiredRoute } from "./wired-route.js";

const wired = (hash: string) => formatRoute(wiredRoute(parseRoute(hash)));

describe("wiredRoute: what the shell wires in phase 2", () => {
  it("keeps every field of the routes the shell wires", () => {
    for (const hash of [
      "#/learn",
      "#/learn/scenario/clear/turn/2?pane=vendors",
      "#/analyze/audit?provider=claude-code",
      "#/analyze/session/s1/audit/turn/2/inspect?provider=pi-agent&pane=tools",
      "#/analyze/session/s1/prompt?pane=system-prompt",
      "#/analyze/rollup?provider=pi-agent",
      "#/analyze/dashboard/compare",
      "#/analyze/dashboard/billing",
      "#/analyze/savings",
      "#/analyze/projects",
    ]) {
      expect(wired(hash)).toBe(hash);
    }
  });

  // Task 3.4: the dashboard's whole state is wired (route-grammar.md §8).
  it("keeps the dashboard's range, basis, list box selections and every tab's filters", () => {
    for (const hash of [
      "#/analyze/dashboard?range=7&basis=billed&f.project=portal,billing&f.model=claude",
      "#/analyze/dashboard?range=all",
      "#/analyze/dashboard/cost-over-time?range=90&period=this-year&bucket=day&scale=own&unit=USD&pricing=today&f.repository=github.com%2Facme%2Fportal",
      "#/analyze/dashboard/compare?range=7&basis=billed&unit=USD&group=repository&versus=last-year&f.project=p1",
      "#/analyze/dashboard/compare?group=project",
      "#/analyze/dashboard/project?period=last-month&pricing=today&f.project=portal",
      "#/analyze/dashboard/billing?project=portal&month=2026-11",
      "#/analyze/dashboard/savings?range=7&basis=billed&days=7",
    ]) {
      expect(wired(hash)).toBe(hash);
    }
  });

  it("drops the selections of a dashboard route too long for the address, keeping the rest (§4.2, last row)", () => {
    const values = Array.from({ length: 120 }, (_, index) => `${"s".repeat(80)}-${index}`);
    const route = { kind: "dashboard", range: "7", basis: "billed", selections: { session: values }, tab: { id: "overview" } } as const;
    expect(formatRoute(route).length).toBeGreaterThan(MAX_HASH_LENGTH);

    expect(formatRoute(wiredRoute(route))).toBe("#/analyze/dashboard?range=7&basis=billed");
  });

  it("returns a dashboard route that fits as it is, so a caller can tell nothing was dropped", () => {
    const route = parseRoute("#/analyze/dashboard?f.project=portal");
    expect(wiredRoute(route)).toBe(route);
  });

  it("keeps the savings filters of the Savings view and of the dashboard's Savings tab (task 3.5)", () => {
    for (const hash of [
      "#/analyze/savings?pricing=today&days=7&only=pi-agent&sim=1",
      "#/analyze/savings?days=90",
      "#/analyze/dashboard/savings?pricing=today&days=7&only=pi-agent&sim=1",
    ]) {
      expect(wired(hash)).toBe(hash);
    }
  });

  it("keeps the rollup range (task 3.3)", () => {
    for (const hash of ["#/analyze/rollup?range=7", "#/analyze/rollup?provider=pi-agent&range=all", "#/analyze/rollup?range=90"]) {
      expect(wired(hash)).toBe(hash);
    }
  });

  it("keeps the replay options of a session (task 3.6)", () => {
    for (const hash of [
      "#/analyze/session/s1/turn/3?replay=gpt-5.4-nano&channel=api&compare=1",
      "#/analyze/session/s1?provider=claude-code&replay=gpt-5.4-nano",
      "#/analyze/session/s1/audit?channel=copilot",
      "#/analyze/session/s1?compare=1",
    ]) {
      expect(wired(hash)).toBe(hash);
    }
  });
});
