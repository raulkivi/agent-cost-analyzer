// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { formatRoute, parseRoute } from "./route.js";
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

  it("drops the dashboard range, basis, selections and every tab filter, keeping the tab", () => {
    expect(wired("#/analyze/dashboard/compare?range=7&basis=billed&unit=USD&group=repository&versus=last-year&f.project=p1")).toBe(
      "#/analyze/dashboard/compare",
    );
    expect(wired("#/analyze/dashboard/cost-over-time?period=this-year&bucket=day&scale=own")).toBe("#/analyze/dashboard/cost-over-time");
    expect(wired("#/analyze/dashboard/billing?project=portal&month=2026-11")).toBe("#/analyze/dashboard/billing");
  });

  it("drops the dashboard range with the Savings tab's filters kept", () => {
    expect(wired("#/analyze/dashboard/savings?range=7&basis=billed&days=7")).toBe("#/analyze/dashboard/savings?days=7");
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
