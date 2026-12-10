// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { CSSProperties } from "react";
import type { ProductFeatures } from "@agent-cost-analyzer/domain";
import { LIST_COLUMN_WIDTH, layoutFor, type Layout } from "../lib/layout.js";
import type { CenterView, Mode } from "../routes/shell-view.js";

// Analyze-mode center views: the existing turns table, one session's
// tool-call audit, the cross-session audit (Phase 9.10), or the
// cross-provider associative insights dashboard (Phase 9.11).
const CENTER_VIEW_OPTIONS = [
  { value: "turns", label: "Turns" },
  { value: "session-audit", label: "Tool audit" },
  { value: "rollup", label: "All sessions" },
  { value: "dashboard", label: "Dashboard" },
] as const;

// Phase 16 SR14 (owner decision, SR11 question 11): the extension's Savings
// view follows Dashboard; the standalone app's is a Dashboard view after Billing.
const SAVINGS_CENTER_VIEW = { value: "savings", label: "Savings" } as const;

export type CenterViewOption = (typeof CENTER_VIEW_OPTIONS)[number] | typeof SAVINGS_CENTER_VIEW;

// What the center column's body shows: an Analyze view, else the turns.
export type CenterBody = "savings" | "dashboard" | "rollup" | "session-audit" | "turns";

export interface ShellLayoutInput {
  features: ProductFeatures;
  mode: Mode;
  centerView: CenterView;
  // The panel's own width (§3.5 Layout), undefined until measured.
  width: number | undefined;
}

// Which columns and Analyze views the shell shows.
export interface ShellLayout {
  layout: Layout;
  // The extension's sidebar lists the sessions (Sessions view) and the
  // scenarios (Learn view), so the panel gives that column to the turns.
  listColumn: boolean;
  centerViewOptions: readonly CenterViewOption[];
  centerBody: CenterBody;
  // Where the Savings tab lives: a Dashboard view where the Billing tab is
  // (the standalone app), else a view of its own after Dashboard (the extension).
  savingsInDashboard: boolean;
  // These views read every provider themselves, so they hide the session list.
  fullWidthView: boolean;
  // "All sessions" hides the right column, and so do the full-width views.
  hideRightColumn: boolean;
}

export function shellLayoutFor({ features, mode, centerView, width }: ShellLayoutInput): ShellLayout {
  const listColumn = !features.sessionSidebar;
  const showDashboard = mode === "analyze" && centerView === "dashboard";
  const savingsInCenter = features.savingsReport && !features.projectsAndBilling;
  const showSavings = mode === "analyze" && savingsInCenter && centerView === "savings";
  const fullWidthView = showDashboard || showSavings;
  return {
    layout: layoutFor(width, { listColumn }),
    listColumn,
    centerViewOptions: savingsInCenter ? [...CENTER_VIEW_OPTIONS, SAVINGS_CENTER_VIEW] : CENTER_VIEW_OPTIONS,
    centerBody: centerBodyOf(mode, centerView, showSavings, showDashboard),
    savingsInDashboard: features.savingsReport && features.projectsAndBilling,
    fullWidthView,
    hideRightColumn: mode === "analyze" && (centerView === "rollup" || fullWidthView),
  };
}

function centerBodyOf(mode: Mode, centerView: CenterView, showSavings: boolean, showDashboard: boolean): CenterBody {
  if (showSavings) return "savings";
  if (showDashboard) return "dashboard";
  if (mode === "analyze" && (centerView === "rollup" || centerView === "session-audit")) return centerView;
  return "turns";
}

// §3.5 Layout: list (when shown), center and right column at wide widths;
// list and center at medium, with the right column in a drawer; one column
// at narrow widths. The center is minmax(0, 1fr) so the turns table scrolls
// inside it instead of widening the page past the panel (step 10.11).
const RIGHT_COLUMN_WIDTH = 288;

export function gridColumns(layout: Layout, listColumn: boolean): string {
  const list = listColumn ? `${LIST_COLUMN_WIDTH}px ` : "";
  if (layout === "wide") return `${list}minmax(0, 1fr) ${RIGHT_COLUMN_WIDTH}px`;
  if (layout === "medium") return `${list}minmax(0, 1fr)`;
  return "minmax(0, 1fr)";
}

// The center column spans whatever the session list and right column leave.
export function centerColumnStyle(
  layout: Layout,
  listColumn: boolean,
  fullWidth: boolean,
  hideRightColumn: boolean,
): CSSProperties | undefined {
  if (layout === "narrow") return undefined;
  if (fullWidth) return { gridColumn: "1 / -1" };
  return layout === "wide" && hideRightColumn ? { gridColumn: listColumn ? "2 / -1" : "1 / -1" } : undefined;
}
