// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useEffect, useMemo, useState } from "react";
import type { InsightsDataset } from "@agent-cost-analyzer/domain";
import { monthOptions } from "../../components/billing/BillingTab.js";
import type { DashboardTabControls, SelectionControl } from "../../components/insights/InsightsDashboard.js";
import { back, commit } from "../../lib/associative/selections.js";
import { formatRoute, type CostBasis, type DashboardTab, type DashboardTabId, type DayRange } from "../../routes/route.js";
import { useRouteControl } from "../../routes/route-context.js";
import { dashboardRoute } from "../../routes/shell-view.js";
import type { HistoryMode } from "../../routes/use-route.js";
import {
  billingMonthOf,
  billingProjectOf,
  compareGroupOf,
  correctedDashboard,
  costFiltersOf,
  costFilterStateOf,
  dashboardOf,
  fieldValuesOf,
  heldSelectionsFor,
  selectionHistoryOf,
  withBasis,
  withRange,
  withSelections,
  type DashboardRoute,
  type HeldSelections,
  type SelectionTrail,
} from "./dashboard-model.js";

export interface DashboardRouteOptions {
  // The dataset loaded for the route's range; null until it is here.
  dataset: InsightsDataset | null;
  // The dashboard's clock: the Billing tab's months come from it.
  now: Date;
}

export interface DashboardRouteState {
  // The dashboard the route names, corrected for the loaded data (§4.2).
  route: DashboardRoute;
  editingProjects: boolean;
  setRange(range: DayRange): void;
  setBasis(basis: CostBasis): void;
  setTab(tab: DashboardTabId): void;
  setEditingProjects(editing: boolean): void;
  selections: SelectionControl;
  tabs: DashboardTabControls;
}

// The dashboard's slice of the route and every write to it, with
// route-grammar.md §7's history rule: a tab and the Projects editor push,
// every filter, the range and a selection replace. Nothing here copies the
// route into state: the state kept is what the route cannot hold (the
// dashboard's own selection Back, selections too long for the address, a
// statement period it cannot name, and the dashboard that opened the editor).
export function useDashboardRoute({ dataset, now }: DashboardRouteOptions): DashboardRouteState {
  const { route: current, hash, navigate, leaveTo, correct } = useRouteControl();
  const editingProjects = current.kind === "projects";
  const written = dashboardOf(current);

  // §4.2: values the loaded data or the clock rule out are corrected by a
  // guarded replace; until it lands this render already reads without them,
  // so no request names them.
  const months = useMemo(() => monthOptions(now).map((month) => month.value), [now]);
  const fieldValues = useMemo(() => (dataset ? fieldValuesOf(dataset) : null), [dataset]);
  const projects = useMemo(() => (dataset ? (dataset.projects ?? []) : null), [dataset]);
  const projectIds = useMemo(() => projects?.map((project) => project.id) ?? null, [projects]);
  const corrected = useMemo(
    () => (editingProjects ? written : correctedDashboard(written, { fieldValues, projectIds, months })),
    [editingProjects, written, fieldValues, projectIds, months],
  );
  useEffect(() => {
    if (current.kind === "dashboard" && corrected !== current) correct(corrected);
  }, [current, corrected, correct]);

  const [held, setHeld] = useState<HeldSelections | null>(null);
  const route = useMemo(
    () => (held !== null && held.key === formatRoute(corrected) ? { ...corrected, selections: held.selections } : corrected),
    [held, corrected],
  );
  const write = (next: DashboardRoute, how: HistoryMode) => {
    setHeld(heldSelectionsFor(next));
    navigate(next, how);
  };

  const [trail, setTrail] = useState<SelectionTrail | null>(null);
  const selectionHistory = selectionHistoryOf(trail, route.range, route.selections);
  const selections: SelectionControl = {
    present: selectionHistory.present,
    canGoBack: selectionHistory.past.length > 0,
    onChange: (next) => {
      const committed = commit(selectionHistory, next);
      if (committed === selectionHistory) return;
      setTrail({ range: route.range, ...committed });
      write(withSelections(route, next), "replace");
    },
    onBack: () => {
      const previous = back(selectionHistory);
      if (previous === selectionHistory) return;
      setTrail({ range: route.range, ...previous });
      write(withSelections(route, previous.present), "replace");
    },
  };

  // The Projects editor's Back returns to the dashboard that opened it (§7).
  const [opener, setOpener] = useState<DashboardRoute | null>(null);
  // A statement picked from the issued list whose period the route cannot
  // name (a range, or a month older than the 12 offered): shown while the
  // route stays where it was picked.
  const [picked, setPicked] = useState<{ hash: string; period: string } | null>(null);
  const pickedPeriod = picked !== null && picked.hash === hash ? picked.period : undefined;

  const setTabFilters = (tab: DashboardTab) => write({ ...route, tab }, "replace");
  const tab = route.tab;
  const tabs: DashboardTabControls = {};
  if (tab.id === "cost-over-time") {
    tabs.costOverTime = {
      filters: costFilterStateOf(tab.cost, tab.bucket),
      onFiltersChange: (filters) => setTabFilters({ ...tab, cost: costFiltersOf(filters), bucket: filters.bucket }),
      scale: tab.scale,
      onScaleChange: (scale) => setTabFilters({ ...tab, scale }),
    };
  } else if (tab.id === "compare") {
    tabs.compare = {
      filters: costFilterStateOf(tab.cost, "week"),
      onFiltersChange: (filters) => setTabFilters({ ...tab, cost: costFiltersOf(filters) }),
      groupBy: compareGroupOf(tab.group, route.selections),
      onGroupByChange: (group) => setTabFilters({ ...tab, group }),
      comparePeriod: tab.versus,
      onComparePeriodChange: (versus) => setTabFilters({ ...tab, versus }),
    };
  } else if (tab.id === "project") {
    tabs.project = { filters: costFilterStateOf(tab.cost, "month"), onFiltersChange: (filters) => setTabFilters({ ...tab, cost: costFiltersOf(filters) }) };
  } else if (tab.id === "billing") {
    tabs.billing = {
      projectId: billingProjectOf(tab.project, projects ?? [], route.selections),
      onProjectChange: (project) => setTabFilters({ ...tab, project }),
      period: pickedPeriod ?? billingMonthOf(tab.month, months),
      onPeriodChange: (period) => {
        if (months.includes(period)) {
          setPicked(null);
          setTabFilters({ ...tab, month: period });
        } else {
          setPicked({ hash, period });
        }
      },
    };
  }

  return {
    route,
    editingProjects,
    setRange: (range) => write(withRange(range), "replace"),
    setBasis: (basis) => write(withBasis(route, basis), "replace"),
    setTab: (id) => {
      if (id !== route.tab.id) write(dashboardRoute(id, route), "push");
    },
    setEditingProjects: (editing) => {
      if (editing) {
        setOpener(route);
        navigate({ kind: "projects" }, "push");
      } else {
        leaveTo(opener ?? dashboardRoute("billing"));
      }
    },
    selections,
    tabs,
  };
}
