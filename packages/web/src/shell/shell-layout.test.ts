// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { ProductFeatures } from "@agent-cost-analyzer/domain";
import { LIST_COLUMN_WIDTH } from "../lib/layout.js";
import type { CenterView } from "../routes/shell-view.js";
import { FALLBACK_FEATURES } from "./fallback-features.js";
import { centerColumnStyle, gridColumns, shellLayoutFor } from "./shell-layout.js";

const standalone: ProductFeatures = { ...FALLBACK_FEATURES, savingsReport: true, projectsAndBilling: true };
const extension: ProductFeatures = { ...FALLBACK_FEATURES, sessionSidebar: true, crossProviderInsights: false, savingsReport: true };

describe("shellLayoutFor", () => {
  it("shows the list column unless the host's sidebar lists the sessions", () => {
    expect(shellLayoutFor({ features: standalone, mode: "analyze", centerView: "turns", width: undefined }).listColumn).toBe(true);
    expect(shellLayoutFor({ features: extension, mode: "analyze", centerView: "turns", width: undefined }).listColumn).toBe(false);
  });

  it("measures the layout by the panel's width and the list column", () => {
    const width = 480 + 32 + LIST_COLUMN_WIDTH + 16;
    expect(shellLayoutFor({ features: standalone, mode: "analyze", centerView: "turns", width }).layout).toBe("medium");
    expect(shellLayoutFor({ features: extension, mode: "analyze", centerView: "turns", width }).layout).toBe("medium");
    expect(shellLayoutFor({ features: standalone, mode: "analyze", centerView: "turns", width: 400 }).layout).toBe("narrow");
    expect(shellLayoutFor({ features: standalone, mode: "analyze", centerView: "turns", width: undefined }).layout).toBe("wide");
  });

  it("puts Savings in the dashboard when the product has Billing, else in a view of its own after Dashboard", () => {
    const inDashboard = shellLayoutFor({ features: standalone, mode: "analyze", centerView: "dashboard", width: undefined });
    expect(inDashboard.savingsInDashboard).toBe(true);
    expect(inDashboard.centerViewOptions.map((option) => option.value)).toEqual(["turns", "session-audit", "rollup", "dashboard"]);
    const ownView = shellLayoutFor({ features: extension, mode: "analyze", centerView: "savings", width: undefined });
    expect(ownView.savingsInDashboard).toBe(false);
    expect(ownView.centerViewOptions.map((option) => option.label)).toEqual(["Turns", "Tool audit", "All sessions", "Dashboard", "Savings"]);
    expect(ownView.centerBody).toBe("savings");
  });

  it("offers no Savings at all without the savings report", () => {
    const none = shellLayoutFor({ features: FALLBACK_FEATURES, mode: "analyze", centerView: "savings", width: undefined });
    expect(none.savingsInDashboard).toBe(false);
    expect(none.centerBody).toBe("turns");
    expect(none.centerViewOptions).toHaveLength(4);
  });

  it("gives the dashboard and Savings the full width, and hides the right column for them and All sessions", () => {
    const dashboard = shellLayoutFor({ features: standalone, mode: "analyze", centerView: "dashboard", width: undefined });
    expect(dashboard).toMatchObject({ centerBody: "dashboard", fullWidthView: true, hideRightColumn: true });
    const rollup = shellLayoutFor({ features: standalone, mode: "analyze", centerView: "rollup", width: undefined });
    expect(rollup).toMatchObject({ centerBody: "rollup", fullWidthView: false, hideRightColumn: true });
    const turns = shellLayoutFor({ features: standalone, mode: "analyze", centerView: "turns", width: undefined });
    expect(turns).toMatchObject({ centerBody: "turns", fullWidthView: false, hideRightColumn: false });
  });

  it("shows no Analyze view in Learn, whatever the center view says", () => {
    const learn = shellLayoutFor({ features: extension, mode: "learn", centerView: "savings", width: undefined });
    expect(learn).toMatchObject({ centerBody: "turns", fullWidthView: false, hideRightColumn: false });
    expect(shellLayoutFor({ features: standalone, mode: "learn", centerView: "dashboard", width: undefined }).fullWidthView).toBe(false);
  });
});

describe("shellLayoutFor's center body", () => {
  const body = (features: ProductFeatures, mode: "learn" | "analyze", centerView: CenterView) =>
    shellLayoutFor({ features, mode, centerView, width: undefined }).centerBody;

  it("is the view the route names in Analyze", () => {
    expect(body(standalone, "analyze", "dashboard")).toBe("dashboard");
    expect(body(standalone, "analyze", "rollup")).toBe("rollup");
    expect(body(standalone, "analyze", "session-audit")).toBe("session-audit");
    expect(body(standalone, "analyze", "turns")).toBe("turns");
    expect(body(extension, "analyze", "savings")).toBe("savings");
  });

  it("is the turns where the product has no Savings view of its own", () => {
    expect(body(standalone, "analyze", "savings")).toBe("turns");
    expect(body(FALLBACK_FEATURES, "analyze", "savings")).toBe("turns");
  });

  it("is always the turns in Learn", () => {
    for (const view of ["turns", "session-audit", "rollup", "dashboard", "savings"] as const) {
      expect(body(extension, "learn", view)).toBe("turns");
    }
  });
});

describe("gridColumns", () => {
  it("has the list, the center and the right column at wide widths", () => {
    expect(gridColumns("wide", true)).toBe(`${LIST_COLUMN_WIDTH}px minmax(0, 1fr) 288px`);
    expect(gridColumns("wide", false)).toBe("minmax(0, 1fr) 288px");
  });

  it("drops the right column at medium widths and the list at narrow ones", () => {
    expect(gridColumns("medium", true)).toBe(`${LIST_COLUMN_WIDTH}px minmax(0, 1fr)`);
    expect(gridColumns("narrow", true)).toBe("minmax(0, 1fr)");
  });
});

describe("centerColumnStyle", () => {
  it("leaves the narrow layout's one column alone", () => {
    expect(centerColumnStyle("narrow", true, true, true)).toBeUndefined();
  });

  it("spans the whole grid for a full-width view", () => {
    expect(centerColumnStyle("wide", true, true, true)).toEqual({ gridColumn: "1 / -1" });
    expect(centerColumnStyle("medium", true, true, false)).toEqual({ gridColumn: "1 / -1" });
  });

  it("takes the hidden right column's room at wide widths", () => {
    expect(centerColumnStyle("wide", true, false, true)).toEqual({ gridColumn: "2 / -1" });
    expect(centerColumnStyle("wide", false, false, true)).toEqual({ gridColumn: "1 / -1" });
    expect(centerColumnStyle("wide", true, false, false)).toBeUndefined();
    expect(centerColumnStyle("medium", true, false, true)).toBeUndefined();
  });
});
