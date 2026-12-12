// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AI_CREDIT_CONVERSION_NOTE, redactRepositoryKey, type CostBasisChoice, type CostComparison, type CostSeries, type CostEstimate, type CostVariance, type ProjectCost, type ProjectsFile, type ProjectsState, type RepositoryList, type StatementAnswer } from "@agent-cost-analyzer/domain";
import type {
  FailureCategory,
  InsightFinding,
  InsightSessionRow,
  InsightsDataset,
  InsightToolCallRow,
  InsightTurnRow,
} from "@agent-cost-analyzer/domain";
import type { ComparePeriod, CostCompareGroupBy } from "@agent-cost-analyzer/domain";
import type { CostCompareQuery, CostSeriesQuery, CostVarianceQuery, ProjectCostQuery } from "../../api-client/cost-analysis.js";
import { fetchInsights, type InsightsQuery } from "../../api-client/insights.js";
import { valueBarsModel } from "../../lib/bars-model.js";
import { HorizontalBars } from "../../charts/HorizontalBars.js";
import { TrendColumns } from "../../charts/TrendColumns.js";
import { createAssociativeEngine } from "../../lib/associative/engine.js";
import type { Selections } from "../../lib/associative/data-model.js";
import { back, clearAll, clearField, commit, emptyHistory, selectOnly, toggleValue } from "../../lib/associative/selections.js";
import { CATEGORY_LABELS, formatCompact, formatFailureRate, STATUS_META } from "../../lib/audit-format.js";
import { createInsightsModel, FIELD, LIST_BOX_GROUPS, NO_PROJECT, SEVERITY_ORDER, TABLE, UNATTRIBUTED, type FieldId } from "../../lib/insights/insights-model.js";
import {
  aiCreditsByDay,
  aiCreditsByDayModel,
  computeKpis,
  costTotalFor,
  countBy,
  formatCostTotal,
  tokensByModel,
  tokensByModelBars,
  type TokenKind,
  toolCallsByTool,
  topSessionsByCredits,
  type InsightRowsView,
} from "../../lib/insights/measures.js";
import { buildNarrative } from "../../lib/insights/narrative.js";
import { formatUsd } from "../../lib/ai-credits-usd.js";
import { useCancellableLoad, type LoadState } from "../../lib/use-cancellable-load.js";
import { useContainerWidth } from "../../lib/use-container-width.js";
import { AsyncView, cancelledEmptyState } from "../ui/AsyncView.js";
import { Blueprint } from "../ui/Blueprint.js";
import { SegmentedControl } from "../ui/SegmentedControl.js";
import { Tabs, tabPanelProps } from "../ui/Tabs.js";
import { UserPriceTag } from "../ui/UserPriceTag.js";
import { StatTile } from "../ui/StatTile.js";
import { CompareTab } from "./CompareTab.js";
import type { CostFilterState } from "./CostFilters.js";
import { CostOverTimeTab, type CostOrders } from "./CostOverTimeTab.js";
import { CurrentSelections } from "./CurrentSelections.js";
import { ProjectTab } from "./ProjectTab.js";
import { BillingTab } from "../billing/BillingTab.js";
import { ProjectsEditor } from "../projects/ProjectsEditor.js";
import type { EstimateQuery, StatementQuery } from "../../api-client/statements.js";
import { FindingsTable } from "./FindingsTable.js";
import { ListBox } from "./ListBox.js";

type RangePreset = "7" | "30" | "90" | "all";

const RANGE_OPTIONS = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "all", label: "All time" },
] as const;

// Most recent sessions per provider — enough history for anomaly and
// behaviour-change baselines without parsing every log on disk.
const SESSIONS_PER_PROVIDER = 200;
const TOP_SESSIONS = 10;

const TOKEN_SERIES: { id: TokenKind; label: string; color: string }[] = [
  { id: "uncachedInput", label: "Uncached input", color: "var(--color-series-1)" },
  { id: "cacheWrite", label: "Cache write", color: "var(--color-series-4)" },
  { id: "cacheRead", label: "Cache read", color: "var(--color-series-3)" },
  { id: "reasoning", label: "Reasoning", color: "var(--color-series-7)" },
  { id: "output", label: "Output", color: "var(--color-series-2)" },
];

const TOOL_SERIES = [
  { id: "succeeded", label: "Succeeded", color: STATUS_META.success.color, pattern: STATUS_META.success.pattern },
  { id: "failed", label: "Failed", color: STATUS_META.error.color, pattern: STATUS_META.error.pattern },
  { id: "unknown", label: "Unknown", color: STATUS_META.unknown.color, pattern: STATUS_META.unknown.pattern },
];

// Step 15.6 (plan §5, D3): totals use each turn's preferred basis unless the
// view picks one.
const COST_BASIS_OPTIONS = [
  { value: "preferred", label: "Preferred" },
  { value: "billed", label: "Billed" },
  { value: "reported", label: "Reported" },
  { value: "priced", label: "Priced" },
] as const;

// Phase 15 step 15.9 (plan §11.1): the Dashboard's views. Step 15.10 adds
// Project; step 15.11 adds Billing and the Projects editor it opens.
export type DashboardView = "overview" | "cost-over-time" | "compare" | "project" | "billing" | "savings";
const VIEW_OPTIONS = [
  { value: "overview", label: "Overview" },
  { value: "cost-over-time", label: "Cost over time" },
  { value: "compare", label: "Compare" },
  { value: "project", label: "Project" },
  { value: "billing", label: "Billing" },
  // Phase 16 SR14 (owner decision, SR11 question 11): after Billing, in the
  // standalone app only, and only when the page passes a `savings` tab.
  { value: "savings", label: "Savings" },
] as const;
// Step 15.14 (plan §11.9): without projects and billing (the extension, D7,
// D19) only the first three views, and a note saying where the rest are.
const COST_VIEW_OPTIONS = VIEW_OPTIONS.filter((option) => option.value !== "project" && option.value !== "billing" && option.value !== "savings");
const OVERVIEW_ONLY = VIEW_OPTIONS.filter((option) => option.value === "overview");

function viewOptionsFor(costAnalysis: boolean, projectsAndBilling: boolean, savings: boolean) {
  const base = !costAnalysis ? OVERVIEW_ONLY : projectsAndBilling ? VIEW_OPTIONS.filter((option) => option.value !== "savings") : COST_VIEW_OPTIONS;
  return savings ? [...base, VIEW_OPTIONS[VIEW_OPTIONS.length - 1]!] : base;
}
export const PROJECTS_AND_BILLING_ELSEWHERE = "Billing and estimates: in the Agent Cost Analyzer app";
// Below this the views are a select (plan §11.1), as the session view's are.
const VIEW_SELECT_BELOW = 700;
const PLACEHOLDERS = { project: NO_PROJECT, repository: UNATTRIBUTED };

const FAILED_SERIES = [{ id: "failed", label: "Failed", color: STATUS_META.error.color }];
const CALLS_SERIES = [{ id: "calls", label: "Calls", color: STATUS_META.success.color }];

// The dataset request for a range; exported for a page that loads it itself.
export function insightsQueryFor(preset: RangePreset, now: Date): InsightsQuery {
  if (preset === "all") {
    return { limit: SESSIONS_PER_PROVIDER };
  }
  const since = new Date(now.getTime() - Number(preset) * 24 * 60 * 60 * 1000);
  return { since: since.toISOString().slice(0, 10), limit: SESSIONS_PER_PROVIDER };
}

interface InsightsDashboardProps {
  loadDataset?: (query: InsightsQuery, signal: AbortSignal) => Promise<InsightsDataset>;
  now?: Date;
  // ProductProfile.features.crossProviderInsights (vscode-extension.md G10):
  // false for a single-provider product, which then gets no Provider list
  // box or column and no cross-provider wording.
  crossProvider?: boolean;
  // ProductProfile.features.costAnalysis (step 15.9): the Cost over time and
  // Compare tabs over GET /api/cost/*; off in the extension until step 15.14.
  costAnalysis?: boolean;
  // ProductProfile.features.projectsAndBilling (step 15.14): the Project and
  // Billing tabs; true by default (the standalone app).
  projectsAndBilling?: boolean;
  loadCostSeries?: (query: CostSeriesQuery, signal: AbortSignal) => Promise<CostSeries>;
  loadCostComparison?: (query: CostCompareQuery, signal: AbortSignal) => Promise<CostComparison>;
  // Step 15.10: the Project tab.
  loadProjectCost?: (query: ProjectCostQuery, signal: AbortSignal) => Promise<ProjectCost>;
  loadCostVariance?: (query: CostVarianceQuery, signal: AbortSignal) => Promise<CostVariance>;
  // Step 15.11: the Billing tab and the Projects editor (injectable for tests).
  billing?: BillingDeps;
  // Phase 16 SR14: the Savings tab, supplied by the page so this dashboard
  // knows nothing of reports; its view appears only when given.
  savings?: ReactNode;
  // Ledger v2 task 2.2: the page's route can hold the tab and whether the
  // Projects editor is open. Without these the dashboard keeps them itself.
  // `reset` is a new range starting over on Overview, not the user's pick.
  view?: DashboardView;
  onViewChange?: (view: DashboardView, reason: "select" | "reset") => void;
  editingProjects?: boolean;
  onEditingProjectsChange?: (editing: boolean) => void;
  // Ledger v2 task 3.4: the page's route can hold the range, the cost basis,
  // the list box selections and each tab's filters, and the page can load
  // the dataset for the range itself. Without these the dashboard keeps them.
  range?: RangePreset;
  // A new range starts over (route-grammar.md §7): the page resets the tab,
  // the cost basis and the selections with it, in one change.
  onRangeChange?: (range: RangePreset) => void;
  basis?: CostBasisChoice;
  onBasisChange?: (basis: CostBasisChoice) => void;
  selections?: SelectionControl;
  load?: DatasetLoad;
  tabs?: DashboardTabControls;
}

// The list box selections and the dashboard's own Back over them (QlikView's
// Back), held by the page.
export interface SelectionControl {
  present: Selections;
  canGoBack: boolean;
  onChange: (next: Selections) => void;
  onBack: () => void;
}

// The dataset for the range, loaded by the page; Cancel and Retry act on that load.
export interface DatasetLoad {
  state: LoadState<InsightsDataset>;
  cancel: () => void;
  retry: () => void;
}

// Each tab's filters, held by the page; a tab without its entry keeps its own.
export interface DashboardTabControls {
  costOverTime?: { filters: CostFilterState; onFiltersChange: (filters: CostFilterState) => void; scale: "shared" | "own"; onScaleChange: (scale: "shared" | "own") => void };
  compare?: {
    filters: CostFilterState;
    onFiltersChange: (filters: CostFilterState) => void;
    groupBy: CostCompareGroupBy;
    onGroupByChange: (groupBy: CostCompareGroupBy) => void;
    comparePeriod: ComparePeriod;
    onComparePeriodChange: (period: ComparePeriod) => void;
  };
  project?: { filters: CostFilterState; onFiltersChange: (filters: CostFilterState) => void };
  billing?: { projectId: string; onProjectChange: (projectId: string) => void; period: string; onPeriodChange: (period: string) => void };
}

export interface BillingDeps {
  loadStatement?: (query: StatementQuery, signal: AbortSignal) => Promise<StatementAnswer>;
  issue?: (projectId: string, period: string) => Promise<StatementAnswer>;
  loadProjects?: (signal: AbortSignal) => Promise<ProjectsState>;
  loadRepositories?: (signal: AbortSignal) => Promise<RepositoryList>;
  save?: (file: ProjectsFile) => Promise<ProjectsState>;
  loadEstimate?: (query: EstimateQuery, signal: AbortSignal) => Promise<CostEstimate>;
}

// The list boxes, without the Provider facet for a single-provider product.
function listBoxGroups(crossProvider: boolean) {
  return crossProvider
    ? LIST_BOX_GROUPS
    : LIST_BOX_GROUPS.map((group) => ({ ...group, fields: group.fields.filter((fieldId) => fieldId !== FIELD.provider) }));
}

// Phase 9.11 (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/insights-dashboard.md): a QlikView-style
// associative dashboard across every log provider (or the only one, in a
// single-provider product) — list boxes, current
// selections with Back, KPIs, clickable charts, and security/anomaly/
// behaviour-change signals that say what happened, when and why.
export function InsightsDashboard({
  loadDataset = fetchInsights,
  now,
  crossProvider = true,
  costAnalysis = false,
  projectsAndBilling = true,
  loadCostSeries,
  loadCostComparison,
  loadProjectCost,
  loadCostVariance,
  billing = {},
  savings,
  view,
  onViewChange,
  editingProjects: editingProjectsProp,
  onEditingProjectsChange,
  range,
  onRangeChange,
  basis,
  onBasisChange,
  selections,
  load,
  tabs,
}: InsightsDashboardProps) {
  const [ownEditingProjects, setOwnEditingProjects] = useState(false);
  const editingProjects = editingProjectsProp ?? ownEditingProjects;
  const setEditingProjects = onEditingProjectsChange ?? setOwnEditingProjects;
  const [ownPreset, setOwnPreset] = useState<RangePreset>("30");
  const preset = range ?? ownPreset;
  // View and cost basis live here, beside the one toolbar that controls them,
  // so the toolbar stays mounted (and keeps focus) across loading and ready.
  const [ownView, setOwnView] = useState<DashboardView>("overview");
  const setDashboardView = (next: DashboardView, reason: "select" | "reset" = "select") =>
    onViewChange ? onViewChange(next, reason) : setOwnView(next);
  const [ownCostBasis, setOwnCostBasis] = useState<CostBasisChoice>("preferred");
  const costBasis = basis ?? ownCostBasis;
  const setCostBasis = onBasisChange ?? setOwnCostBasis;
  const [measure, width] = useContainerWidth<HTMLDivElement>();
  const [nowTime] = useState(() => (now ?? new Date()).getTime());
  // One Date per mount: a tab whose load depends on `now` would otherwise
  // reload on every render, and a page that holds the filters renders on each write.
  const nowDate = useMemo(() => new Date(nowTime), [nowTime]);
  // The load is cancellable (Cancel on its skeleton): the signal reaches the
  // transport, which stops waiting (and tells the extension host to).
  const loadFor = useCallback(
    (signal: AbortSignal) => loadDataset(insightsQueryFor(preset, new Date(nowTime)), signal),
    [preset, loadDataset, nowTime],
  );
  const internalLoad = useCancellableLoad(loadFor, load === undefined);
  const { state, cancel, retry } = load ?? internalLoad;

  const title = crossProvider ? "Insights across all providers" : "Insights";
  const bodyShown = state.kind === "ready" && state.data.sessions.length > 0;
  const viewOptions = viewOptionsFor(costAnalysis, projectsAndBilling, savings !== undefined);
  // A tab this product does not offer (yet: the profile may still be loading) shows Overview.
  const wantedView = view ?? ownView;
  const dashboardView = viewOptions.some((option) => option.value === wantedView) ? wantedView : "overview";
  // The view row is tabs, with one tabpanel (the body below), unless it is a select or a single view.
  const viewsId = useId();
  const viewsAsSelect = width !== undefined && width > 0 && width < VIEW_SELECT_BELOW;
  const viewsAsTabs = viewOptions.length > 1 && !viewsAsSelect;

  // A new range starts over on Overview, as the remounted body used to.
  function changeRange(next: RangePreset) {
    if (onRangeChange) return onRangeChange(next);
    setOwnPreset(next);
    if (dashboardView !== "overview") setDashboardView("overview", "reset");
    setCostBasis("preferred");
  }

  // Leaving the Projects editor, by its Back or the page's: the projects
  // may have changed, so the data loads again on Preferred.
  const wasEditing = useRef(editingProjects);
  useEffect(() => {
    if (wasEditing.current && !editingProjects) {
      // A page that holds the basis returns to the route that opened the
      // editor, its basis included; a page that loads the dataset reloads it.
      if (basis === undefined) setOwnCostBasis("preferred");
      if (load === undefined) internalLoad.retry();
    }
    wasEditing.current = editingProjects;
  }, [editingProjects, basis, load, internalLoad.retry]);

  if (editingProjects) {
    return (
      <ProjectsEditor
        onBack={() => {
          setEditingProjects(false);
          // With the route, Back returns to the tab that opened the editor.
          if (!onEditingProjectsChange) setDashboardView("overview");
        }}
        {...(billing.loadProjects ? { loadProjects: billing.loadProjects } : {})}
        {...(billing.loadRepositories ? { loadRepositories: billing.loadRepositories } : {})}
        {...(billing.save ? { save: billing.save } : {})}
      />
    );
  }

  return (
    <div ref={measure} className="dashboard-root">
      <DashboardToolbar title={title} preset={preset} onPresetChange={changeRange}>
        {bodyShown && viewOptions.length > 1 && (
          <ViewSwitch
            idBase={viewsId}
            value={dashboardView}
            onChange={(next) => setDashboardView(next)}
            options={viewOptions}
            asSelect={viewsAsSelect}
            note={projectsAndBilling || !costAnalysis ? undefined : PROJECTS_AND_BILLING_ELSEWHERE}
          />
        )}
        {bodyShown && dashboardView === "overview" && (
          <div className="insights-cost-basis" role="group" aria-label="Cost basis for totals">
            <span className="text-muted text-xs">Cost basis for totals</span>
            <SegmentedControl name="insights-cost-basis" options={COST_BASIS_OPTIONS} value={costBasis} onChange={setCostBasis} />
          </div>
        )}
      </DashboardToolbar>
      <AsyncView
        status={
          state.kind === "ready"
            ? state.data.sessions.length === 0
              ? "empty"
              : "ready"
            : state.kind === "cancelled"
              ? "empty"
              : state.kind
        }
        loadingText={crossProvider ? "Loading sessions from every provider…" : "Loading sessions…"}
        readyText="Insights loaded."
        skeleton="table"
        onCancel={cancel}
        error={
          state.kind === "error" ? { title: `Could not load insights: ${state.message}`, onRetry: retry } : undefined
        }
        empty={
          state.kind === "cancelled"
            ? cancelledEmptyState(retry)
            : {
                title: crossProvider ? "No sessions in this date range from any provider." : "No sessions in this date range.",
                body: (state.kind === "ready" && providerNotes(state.data).join(" · ")) || "Sessions started before the range aren't counted.",
                action: preset === "all" ? undefined : { label: "Show all time", onClick: () => (onRangeChange ? onRangeChange("all") : setOwnPreset("all")) },
              }
        }
        partial={state.kind === "ready" ? providerNotes(state.data).join(" · ") || undefined : undefined}
      >
        {state.kind === "ready" && (
          <DashboardBody
            dataset={state.data}
            crossProvider={crossProvider}
            now={nowDate}
            loadCostSeries={loadCostSeries}
            loadCostComparison={loadCostComparison}
            loadProjectCost={loadProjectCost}
            loadCostVariance={loadCostVariance}
            billing={billing}
            savings={savings}
            dashboardView={dashboardView}
            costBasis={costBasis}
            onEditProjects={() => setEditingProjects(true)}
            selectionControl={selections}
            tabs={tabs}
            panel={viewsAsTabs ? tabPanelProps(viewsId, dashboardView) : undefined}
            key={state.data.generatedAt + preset}
          />
        )}
      </AsyncView>
    </div>
  );
}

// Providers whose sessions are missing or cut short: partial data (§3.5).
function providerNotes(dataset: InsightsDataset): string[] {
  return dataset.providers.flatMap((provider) => {
    if (!provider.available) {
      return [`${provider.label}: ${provider.unavailableReason ?? "not available"}`];
    }
    if (provider.error) {
      return [`${provider.label}: failed to load (${provider.error})`];
    }
    if (provider.truncated) {
      return [`${provider.label}: showing the ${provider.sessionCount} most recent sessions`];
    }
    return [];
  });
}

interface DashboardBodyProps {
  dataset: InsightsDataset;
  crossProvider: boolean;
  now: Date;
  loadCostSeries?: InsightsDashboardProps["loadCostSeries"];
  loadCostComparison?: InsightsDashboardProps["loadCostComparison"];
  loadProjectCost?: InsightsDashboardProps["loadProjectCost"];
  loadCostVariance?: InsightsDashboardProps["loadCostVariance"];
  billing: BillingDeps;
  savings?: ReactNode;
  dashboardView: DashboardView;
  costBasis: CostBasisChoice;
  onEditProjects: () => void;
  selectionControl?: SelectionControl;
  tabs?: DashboardTabControls;
  // The view tabs' tabpanel attributes, for the wrapper this body already has.
  panel?: ReturnType<typeof tabPanelProps>;
}

// Plan §11.7: a project's colour is its position in the projects file; a
// repository's its place among every repository in the dataset, sorted (as
// the API names them, local keys by folder), so filtering never repaints.
function costOrders(dataset: InsightsDataset): CostOrders {
  const repositories = new Set<string>();
  for (const row of [...dataset.sessions, ...dataset.turns]) {
    if (row.repositoryKey) repositories.add(redactRepositoryKey(row.repositoryKey));
  }
  return { project: (dataset.projects ?? []).map((project) => project.id), repository: [...repositories].sort() };
}

function DashboardBody({ dataset, crossProvider, now, loadCostSeries, loadCostComparison, loadProjectCost, loadCostVariance, billing, savings, dashboardView, costBasis, onEditProjects, selectionControl, tabs, panel }: DashboardBodyProps) {
  const model = useMemo(() => createInsightsModel(dataset), [dataset]);
  const orders = useMemo(() => costOrders(dataset), [dataset]);
  const [measure, mainWidth] = useContainerWidth<HTMLDivElement>();
  const engine = useMemo(() => createAssociativeEngine(model), [model]);
  const [ownHistory, setOwnHistory] = useState(emptyHistory);
  const selections = selectionControl?.present ?? ownHistory.present;
  const changeSelections = (change: (current: Selections) => Selections) =>
    selectionControl ? selectionControl.onChange(change(selectionControl.present)) : setOwnHistory((current) => commit(current, change(current.present)));
  const evaluation = useMemo(() => engine.evaluate(selections), [engine, selections]);

  const view: InsightRowsView = {
    sessions: evaluation.rows<InsightSessionRow>(TABLE.sessions),
    turns: evaluation.rows<InsightTurnRow>(TABLE.turns),
    toolCalls: evaluation.rows<InsightToolCallRow>(TABLE.toolCalls),
    findings: evaluation.rows<InsightFinding>(TABLE.findings),
  };
  const kpis = computeKpis(view);
  const cost = costTotalFor(view.turns, costBasis);
  // Kept out of the Cost tile: a paragraph there made every tile in the row tall.
  const costFootnote = [
    "Cost:",
    cost.apiEquivalentTurns > 0 ? `${cost.apiEquivalentTurns} API-equivalent turns in the cost.` : null,
    cost.amounts.length > 1 && cost.usd !== null ? `About ${formatUsd(cost.usd)} in all.` : null,
    AI_CREDIT_CONVERSION_NOTE,
  ]
    .filter(Boolean)
    .join(" ");
  const fieldsById = new Map(model.fields.map((field) => [field.id, field]));
  const fieldLabel = (fieldId: string) => fieldsById.get(fieldId)?.label ?? fieldId;
  const valueLabel = (fieldId: string, value: string) => fieldsById.get(fieldId)?.display?.(value) ?? value;
  const sessionTitles = new Map(dataset.sessions.map((session) => [session.key, session.title]));
  const singleSelected = (fieldId: FieldId) => (selections[fieldId]?.length === 1 ? selections[fieldId]![0] : undefined);

  // A grouping field's values still selected or possible, in the fixed
  // colour order (then the rest by label).
  function possibleValues(fieldId: FieldId, order: readonly string[]): string[] {
    const values = evaluation
      .values(fieldId)
      .filter((value) => value.state === "selected" || value.state === "possible")
      .map((value) => value.value);
    const rank = (value: string) => (order.includes(value) ? order.indexOf(value) : order.length);
    return [...values].sort((a, b) => rank(a) - rank(b));
  }

  function select(fieldId: FieldId, value: string, additive = false) {
    changeSelections((current) => (additive ? toggleValue(current, fieldId, value) : selectOnly(current, fieldId, value)));
  }

  const severityNote = SEVERITY_ORDER.filter((severity) => kpis.securityFindingsBySeverity[severity] > 0 && severity !== "info")
    .map((severity) => `${kpis.securityFindingsBySeverity[severity]} ${severity}`)
    .join(", ");
  const highOrWorse = kpis.securityFindingsBySeverity.critical + kpis.securityFindingsBySeverity.high;

  // The Savings tab has no field list boxes or selections: it is its own report.
  if (dashboardView === "savings" && savings !== undefined) {
    return (
      <div className="insights-main" ref={measure} {...panel}>
        {savings}
      </div>
    );
  }

  return (
    <div className="insights-layout" {...panel}>
      <aside className="insights-listboxes" aria-label="Fields">
        {listBoxGroups(crossProvider).map((group) => (
          <div key={group.title} className="insights-listbox-group">
            <h6 className="m-0">{group.title}</h6>
            {group.fields.map((fieldId) => (
              <ListBox
                key={fieldId}
                label={fieldLabel(fieldId)}
                values={evaluation.values(fieldId)}
                onSelect={(value, additive) => select(fieldId, value, additive)}
                onClear={() => changeSelections((current) => clearField(current, fieldId))}
              />
            ))}
          </div>
        ))}
        <ul className="listbox-legend" aria-label="List box colours">
          <li><span className="listbox-swatch listbox-value--selected" /> Selected</li>
          <li><span className="listbox-swatch listbox-value--possible" /> Possible</li>
          <li><span className="listbox-swatch listbox-value--alternative" /> Alternative</li>
          <li><span className="listbox-swatch listbox-value--excluded" /> Excluded</li>
        </ul>
      </aside>

      <div className="insights-main" ref={measure}>
                <CurrentSelections
          selections={selections}
          fieldLabel={fieldLabel}
          valueLabel={valueLabel}
          canGoBack={selectionControl ? selectionControl.canGoBack : ownHistory.past.length > 0}
          onClearField={(fieldId) => changeSelections((current) => clearField(current, fieldId))}
          onClearAll={() => changeSelections(() => clearAll())}
          onBack={() => (selectionControl ? selectionControl.onBack() : setOwnHistory(back))}
        />

        {dashboardView === "cost-over-time" ? (
          <CostOverTimeTab
            selections={selections}
            fieldLabel={fieldLabel}
            orders={orders}
            placeholders={PLACEHOLDERS}
            basis={costBasis}
            now={now}
            loadSeries={loadCostSeries}
            {...tabs?.costOverTime}
          />
        ) : dashboardView === "billing" ? (
          <BillingTab
            projects={dataset.projects ?? []}
            selections={selections}
            now={now}
            onEditProjects={onEditProjects}
            {...(billing.loadStatement ? { loadStatement: billing.loadStatement } : {})}
            {...(billing.issue ? { issue: billing.issue } : {})}
            {...(billing.loadEstimate ? { loadEstimate: billing.loadEstimate } : {})}
            {...tabs?.billing}
          />
        ) : dashboardView === "project" ? (
          <ProjectTab
            selections={selections}
            fieldLabel={fieldLabel}
            placeholders={PLACEHOLDERS}
            basis={costBasis}
            now={now}
            findings={dataset.findings}
            turns={dataset.turns}
            {...(loadProjectCost ? { loadProjectCost } : {})}
            {...(loadCostVariance ? { loadVariance: loadCostVariance } : {})}
            {...tabs?.project}
          />
        ) : dashboardView === "compare" ? (
          <CompareTab
            selections={selections}
            possible={{ project: possibleValues(FIELD.project, orders.project), repository: possibleValues(FIELD.repository, []) }}
            fieldLabel={fieldLabel}
            orders={orders}
            placeholders={PLACEHOLDERS}
            basis={costBasis}
            now={now}
            narrow={mainWidth !== undefined && mainWidth > 0 && mainWidth < VIEW_SELECT_BELOW}
            loadComparison={loadCostComparison}
            loadSeries={loadCostSeries}
            {...tabs?.compare}
          />
        ) : (
          <>
          <Blueprint className="audit-section">
            <section role="region" aria-label="What happened">
              <div className="card-kicker">What happened</div>
              <ul className="insights-narrative">
                {buildNarrative(view, { crossProvider }).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </section>
          </Blueprint>

          <div className="stat-tiles">
            <StatTile
              label="Cost"
              wide
              value={formatCostTotal(cost)}
              note={
                <>
                  {`${cost.knownTurns} of ${cost.turns} turns known`}<UserPriceTag ids={cost.userPriceVersionIds} />
                </>
              }
            />
            <StatTile
              label="AI Credits"
              value={kpis.aiCredits.known > 0 ? kpis.aiCredits.total.toFixed(2) : "—"}
              note={`${kpis.aiCredits.known} of ${kpis.aiCredits.count} turns known`}
            />
            <StatTile label="Sessions" value={String(kpis.sessions)} />
            <StatTile label="Turns" value={formatCompact(kpis.turns)} />
            <StatTile
              label="Cache hit ratio"
              value={kpis.cacheHitRatio === null ? "—" : `${Math.round(kpis.cacheHitRatio * 100)}%`}
              note="cache read ÷ all input"
            />
            <StatTile
              label="Output tokens"
              value={kpis.output.known > 0 ? formatCompact(kpis.output.total) : "—"}
              note={`${kpis.output.known} of ${kpis.output.count} turns known`}
            />
            <StatTile label="Tool calls" value={formatCompact(kpis.toolCalls)} />
            <StatTile
              label="Failure rate"
              value={formatFailureRate(kpis.failureRate)}
              note={`${kpis.failed} of ${kpis.knownOutcomes} with a known outcome`}
              alert={kpis.failed > 0}
            />
            <StatTile
              label="Security signals"
              value={String(kpis.securityFindings)}
              note={severityNote || undefined}
              alert={highOrWorse > 0}
            />
          </div>
          <p className="stat-tiles-footnote" data-testid="stat-tiles-footnote">
            {costFootnote}
          </p>

          <Blueprint className="audit-section">
            <TrendColumns
              kicker="AI Credits by day"
              model={aiCreditsByDayModel(aiCreditsByDay(view.sessions, view.turns))}
              format={(value) => value.toFixed(2)}
              selectedKeys={selections[FIELD.date] ?? []}
              onSelect={(date, additive) => select(FIELD.date, date, additive)}
              emptyText="No known AI Credits in the current selection."
            />
          </Blueprint>

          <div className="audit-grid-2">
            <Blueprint className="audit-section">
              <HorizontalBars
                model={tokensByModelBars(
                  tokensByModel(view.turns),
                  TOKEN_SERIES.map(({ id, label }) => ({ key: id, label })),
                )}
                series={TOKEN_SERIES}
                format={String}
                kicker="Tokens by model"
                selectedKey={singleSelected(FIELD.model)}
                onSelect={(model) => select(FIELD.model, model)}
                emptyText="No turns."
              />
            </Blueprint>
            <Blueprint className="audit-section">
              <HorizontalBars
                model={valueBarsModel({
                  title: "Tool calls by tool",
                  series: TOOL_SERIES,
                  rows: toolCallsByTool(view.toolCalls)
                    .slice(0, 12)
                    .map((row) => ({
                      key: row.name,
                      label: row.name,
                      values: { succeeded: row.succeeded, failed: row.failed, unknown: row.unknown },
                    })),
                })}
                series={TOOL_SERIES}
                format={String}
                kicker="Tool calls by tool"
                selectedKey={singleSelected(FIELD.tool)}
                onSelect={(tool) => select(FIELD.tool, tool)}
                emptyText="No tool calls."
              />
            </Blueprint>
            <Blueprint className="audit-section">
              <HorizontalBars
                model={valueBarsModel({
                  title: "Failures by category",
                  series: FAILED_SERIES,
                  rows: countBy(view.toolCalls, (call) => call.failureCategory).map((row) => ({
                    key: row.key,
                    label: CATEGORY_LABELS[row.key as FailureCategory] ?? row.key,
                    values: { failed: row.count },
                  })),
                })}
                series={FAILED_SERIES}
                format={String}
                kicker="Why calls failed"
                selectedKey={singleSelected(FIELD.failureCategory)}
                onSelect={(category) => select(FIELD.failureCategory, category)}
                emptyText="No classified failures."
              />
            </Blueprint>
            <Blueprint className="audit-section">
              <HorizontalBars
                model={valueBarsModel({
                  title: "Shell programs",
                  series: CALLS_SERIES,
                  rows: countBy(view.toolCalls, (call) => call.program)
                    .slice(0, 12)
                    .map((row) => ({ key: row.key, label: row.key, values: { calls: row.count } })),
                })}
                series={CALLS_SERIES}
                format={String}
                kicker="Shell programs"
                selectedKey={singleSelected(FIELD.program)}
                onSelect={(program) => select(FIELD.program, program)}
                emptyText="No shell commands."
              />
            </Blueprint>
          </div>

          <Blueprint className="audit-section">
            <div className="card-kicker">Signals to review</div>
            <p className="text-muted text-xs m-0">
              Rule-based security signals, statistical anomalies and behaviour changes. Each is a prompt to look, not a verdict.
            </p>
            <FindingsTable
              findings={view.findings}
              sessionTitle={(key) => sessionTitles.get(key) ?? key}
              onSelectSession={(key) => select(FIELD.session, key)}
            />
          </Blueprint>

          <Blueprint className="audit-section">
            <div className="card-kicker">Most expensive sessions</div>
            <div className="table-scroll">
              <table className="table ledger-table" aria-label="Most expensive sessions">
                <thead>
                  <tr>
                    <th>Session</th>
                    {crossProvider && <th>Provider</th>}
                    <th>Started</th>
                    <th>Turns</th>
                    <th>AI Credits</th>
                  </tr>
                </thead>
                <tbody>
                  {topSessionsByCredits(view.sessions, view.turns, TOP_SESSIONS).map(({ session, aiCredits, turns }) => (
                    <tr key={session.key}>
                      <td className="truncate cell-session">
                        <button type="button" className="btn btn-ghost" onClick={() => select(FIELD.session, session.key)}>
                          {session.title}
                        </button>
                      </td>
                      {crossProvider && <td>{session.providerLabel}</td>}
                      <td>{session.date ?? "—"}</td>
                      <td>{turns}</td>
                      <td>
                        {aiCredits.known > 0 ? aiCredits.total.toFixed(2) : "—"}
                        {aiCredits.known > 0 && aiCredits.known < aiCredits.count && (
                          <span className="text-muted text-2xs"> ({aiCredits.known} of {aiCredits.count} known)</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Blueprint>
          </>
        )}
      </div>
    </div>
  );
}

interface DashboardToolbarProps {
  title: string;
  preset: RangePreset;
  onPresetChange: (preset: RangePreset) => void;
  children?: ReactNode;
}

// One wrapping row: title, range, then the body's view switch and cost basis.
function DashboardToolbar({ title, preset, onPresetChange, children }: DashboardToolbarProps) {
  return (
    <div className="toolbar">
      <h3 className="m-0">{title}</h3>
      <SegmentedControl name="insights-range" options={RANGE_OPTIONS} value={preset} onChange={onPresetChange} />
      {children}
    </div>
  );
}

type ViewOption = (typeof VIEW_OPTIONS)[number];

interface ViewSwitchProps {
  // Prefix of the tab ids; the Dashboard gives the same one to the tabpanel it labels.
  idBase: string;
  value: DashboardView;
  onChange: (view: DashboardView) => void;
  options: readonly ViewOption[];
  asSelect: boolean;
  // Where the views this product leaves out are (step 15.14).
  note?: string;
}

function ViewSwitch({ idBase, value, onChange, options, asSelect, note }: ViewSwitchProps) {
  const control = asSelect ? (
    <label className="view-select">
      <span className="text-muted">View</span>
      <select className="input" aria-label="Dashboard view" value={value} onChange={(event) => onChange(event.target.value as DashboardView)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  ) : (
    // Manual activation: a view changes the route and can load data, so arrow keys only move focus.
    <Tabs idBase={idBase} label="Dashboard views" className="dashboard-views" tabs={options} value={value} onChange={onChange} activation="manual" />
  );
  if (!note) return control;
  return (
    <div className="dashboard-views-row">
      {control}
      <span className="text-muted dashboard-views-note">{note}</span>
    </div>
  );
}
