// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useMemo, useState, type ReactNode } from "react";
import type { ProductFeatures } from "@agent-cost-analyzer/domain";
import { useApiClient } from "../../api-client/api-context.js";
import type { CostCompareQuery, CostSeriesQuery, CostVarianceQuery, ProjectCostQuery } from "../../api-client/cost-analysis.js";
import { InsightsDashboard, type BillingDeps } from "../../components/insights/InsightsDashboard.js";
import { useRouteControl } from "../../routes/route-context.js";
import { dashboardOf } from "./dashboard-model.js";
import { useDashboardInsights } from "./use-dashboard-insights.js";
import { useDashboardRoute } from "./use-dashboard-route.js";

export interface DashboardProps {
  // From the product profile the shell loaded: which tabs this product has
  // (route-grammar.md §6), and whether it reads more than one provider.
  features: Pick<ProductFeatures, "crossProviderInsights" | "costAnalysis" | "projectsAndBilling">;
  // The Savings tab, composed by the shell from the savings feature; the tab
  // shows only when it is given (the standalone app).
  savings?: ReactNode;
}

// The cross-provider dashboard: its state is the route's (range, cost basis,
// list box selections, the tab and its filters, Billing's project and
// month, the Projects editor), its data comes from the provided API client.
export function Dashboard({ features, savings }: DashboardProps) {
  const api = useApiClient();
  // One clock per mount, as the dashboard always had: ranges and months come from it.
  const [now] = useState(() => new Date());
  const { route } = useRouteControl();
  const load = useDashboardInsights(api, dashboardOf(route).range, now, route.kind !== "projects");
  const dashboard = useDashboardRoute({ dataset: load.state.kind === "ready" ? load.state.data : null, now });
  const billing = useMemo<BillingDeps>(
    () => ({
      loadStatement: (query, signal) => api.getStatement(query, signal),
      issue: (projectId, period) => api.issueStatement(projectId, period),
      loadEstimate: (query, signal) => api.getCostEstimate(query, signal),
      loadProjects: (signal) => api.getProjects(signal),
      loadRepositories: (signal) => api.getRepositoryList(signal),
      save: (file) => api.saveProjects(file),
    }),
    [api],
  );
  const loaders = useMemo(
    () => ({
      loadCostSeries: (query: CostSeriesQuery, signal: AbortSignal) => api.getCostTimeSeries(query, signal),
      loadCostComparison: (query: CostCompareQuery, signal: AbortSignal) => api.getCostComparison(query, signal),
      loadProjectCost: (query: ProjectCostQuery, signal: AbortSignal) => api.getProjectCost(query, signal),
      loadCostVariance: (query: CostVarianceQuery, signal: AbortSignal) => api.getCostVariance(query, signal),
    }),
    [api],
  );

  return (
    <InsightsDashboard
      now={now}
      crossProvider={features.crossProviderInsights}
      costAnalysis={features.costAnalysis}
      projectsAndBilling={features.projectsAndBilling}
      savings={savings}
      load={load}
      range={dashboard.route.range}
      onRangeChange={dashboard.setRange}
      basis={dashboard.route.basis}
      onBasisChange={dashboard.setBasis}
      selections={dashboard.selections}
      view={dashboard.route.tab.id}
      onViewChange={dashboard.setTab}
      tabs={dashboard.tabs}
      editingProjects={dashboard.editingProjects}
      onEditingProjectsChange={dashboard.setEditingProjects}
      billing={billing}
      {...loaders}
    />
  );
}
