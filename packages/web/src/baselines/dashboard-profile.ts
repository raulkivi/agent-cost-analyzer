// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ProductProfile } from "@agent-cost-analyzer/domain";

// The standalone profile with every Dashboard view on, shared by the
// dashboard baselines; the product route answers it so views follow the flags.
export const dashboardProfile: ProductProfile = {
  productId: "standalone",
  displayName: "Agent Cost Analyzer",
  version: "1.0.0",
  features: { providerSelect: true, crossProviderInsights: true, settingFixes: false, openInEditor: false, sessionSidebar: false, vendorSimulation: false, costAnalysis: true, projectsAndBilling: true, sessionReplay: false, savingsReport: true, monthlyAllowance: false },
};
