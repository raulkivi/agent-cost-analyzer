// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useCallback } from "react";
import type { SavingsSessionRef } from "@agent-cost-analyzer/domain";
import { useApiClient } from "../../api-client/api-context.js";
import type { SavingsQuery } from "../../api-client/savings.js";
import type { InsightsQuery } from "../../api-client/insights.js";
import { SavingsTab, type SavingsProviderOption } from "../../components/savings/SavingsTab.js";
import { useSavingsRoute } from "./use-savings-route.js";

export interface SavingsFeatureProps {
  // The log sources the Provider filter offers, which also label the rows.
  providers: readonly SavingsProviderOption[];
  // The extension reads GitHub Copilot sessions only: no Provider filter.
  copilotOnly: boolean;
  openSessionLabel: string;
  // A cross-view jump into a session: the shell's, because it switches the provider.
  onOpenSession: (session: SavingsSessionRef) => void;
}

// The savings report: its filters live in the route (the Savings view of the
// extension, the Savings tab of the dashboard), its data comes from the
// provided API client.
export function SavingsFeature({ providers, copilotOnly, openSessionLabel, onOpenSession }: SavingsFeatureProps) {
  const api = useApiClient();
  const { values, change } = useSavingsRoute({ providerIds: providers.map((provider) => provider.id), copilotOnly });
  // Stable: the tab reloads whenever its load function changes.
  const loadReport = useCallback((query: SavingsQuery, signal: AbortSignal) => api.getSavingsReport(query, signal), [api]);
  const loadInsights = useCallback((query: InsightsQuery, signal: AbortSignal) => api.getInsights(query, signal), [api]);
  return (
    <SavingsTab
      filters={values}
      onFiltersChange={change}
      loadReport={loadReport}
      loadInsights={loadInsights}
      providers={providers}
      copilotOnly={copilotOnly}
      openSessionLabel={openSessionLabel}
      onOpenSession={onOpenSession}
    />
  );
}
