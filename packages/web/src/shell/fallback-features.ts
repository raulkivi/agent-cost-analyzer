// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ProductFeatures } from "@agent-cost-analyzer/domain";

// What the UI does until the product profile arrives, or when the backend
// can't report one: the standalone app as it has always been (no setting
// fixes or open-in-editor, which need a host). See vscode-extension.md §3.3.
export const FALLBACK_FEATURES: ProductFeatures = {
  providerSelect: true,
  crossProviderInsights: true,
  settingFixes: false,
  openInEditor: false,
  sessionSidebar: false,
  vendorSimulation: false,
  // An older server without GET /api/cost/* (or none at all): no cost tabs.
  costAnalysis: false,
  projectsAndBilling: false,
  sessionReplay: false,
  savingsReport: false,
  monthlyAllowance: false,
};
