// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { CostBucket, CostCompareGroupBy, InsightsDataset } from "@agent-cost-analyzer/domain";
import type { CostFilterState } from "../../components/insights/CostFilters.js";
import { createAssociativeEngine } from "../../lib/associative/engine.js";
import type { Selections as ListBoxSelections } from "../../lib/associative/data-model.js";
import { sameSelections, type SelectionHistory } from "../../lib/associative/selections.js";
import { createInsightsModel } from "../../lib/insights/insights-model.js";
import {
  formatRoute,
  SELECTION_FIELDS,
  type CompareGroup,
  type CostBasis,
  type CostFilters,
  type DayRange,
  type Route,
  type SelectionField,
  type Selections,
} from "../../routes/route.js";
import { dashboardRoute, type DashboardRoute } from "../../routes/shell-view.js";
import { wiredRoute } from "../../routes/wired-route.js";

// The pure rules between the dashboard route (route-grammar.md §2, §8) and
// what the dashboard shows: the writes each control makes, the tabs' filter
// values, the derived defaults, and the semantic fallbacks of §4.2.

export type { DashboardRoute };

// The dashboard route a route stands for: itself, or the default dashboard
// (the Projects editor's route has no dashboard fields).
export function dashboardOf(route: Route): DashboardRoute {
  return route.kind === "dashboard" ? route : dashboardRoute();
}

// §7: a new range starts over on Overview, on Preferred, with nothing selected.
export function withRange(range: DayRange): DashboardRoute {
  return dashboardRoute("overview", { range, basis: "preferred", selections: {} });
}

export function withBasis(route: DashboardRoute, basis: CostBasis): DashboardRoute {
  return { ...route, basis };
}

export function withSelections(route: DashboardRoute, selections: ListBoxSelections): DashboardRoute {
  return { ...route, selections: routeSelectionsOf(selections) };
}

// The list boxes' selections as the route holds them: its fields only, in
// the order chosen, none empty.
export function routeSelectionsOf(selections: ListBoxSelections): Selections {
  const fields = new Set<string>(SELECTION_FIELDS);
  return Object.fromEntries(Object.entries(selections).filter(([field, values]) => fields.has(field) && values.length > 0)) as Selections;
}

// The route's selections as the list boxes read them; a field is never present without values.
export const listBoxSelectionsOf = (selections: Selections): ListBoxSelections => selections as ListBoxSelections;

// The cost tabs' filter row and the route's cost filters.
export function costFilterStateOf({ period, unit, pricing }: CostFilters, bucket: CostBucket): CostFilterState {
  return { preset: period, bucket, unit, pricing };
}

export function costFiltersOf({ preset, unit, pricing }: CostFilterState): CostFilters {
  return { period: preset, unit, pricing };
}

// §2: "auto" is the derived default: by repository when no project and at
// least one repository is selected, else by project. Derived from the route's
// selections, so a link opens on the same grouping.
export function compareGroupOf(group: CompareGroup, selections: Selections): CostCompareGroupBy {
  if (group !== "auto") return group;
  return (selections.project?.length ?? 0) === 0 && (selections.repository?.length ?? 0) > 0 ? "repository" : "project";
}

// §2: the route's project when the projects file has it, else the single
// selected project, else the first; "" without projects.
export function billingProjectOf(project: string | undefined, projects: readonly { id: string }[], selections: Selections): string {
  const has = (id: string | undefined) => id !== undefined && projects.some((candidate) => candidate.id === id);
  if (has(project)) return project!;
  const selected = selections.project?.length === 1 ? selections.project[0] : undefined;
  return has(selected) ? selected! : (projects[0]?.id ?? "");
}

// §2: the route's month when it is offered, else the last ended month
// (the second of the offered months, which start with this one).
export function billingMonthOf(month: string | undefined, offered: readonly string[]): string {
  if (month !== undefined && offered.includes(month)) return month;
  return offered[1] ?? offered[0]!;
}

// Every value each list box field has in a dataset.
export function fieldValuesOf(dataset: InsightsDataset): Map<string, Set<string>> {
  const evaluation = createAssociativeEngine(createInsightsModel(dataset)).evaluate({});
  return new Map(SELECTION_FIELDS.map((field) => [field, new Set(evaluation.values(field).map((value) => value.value))]));
}

export interface DashboardFacts {
  // Each field's values in the loaded dataset; null until it is loaded.
  fieldValues: ReadonlyMap<string, ReadonlySet<string>> | null;
  // The projects file's project ids; null until the dataset is loaded.
  projectIds: readonly string[] | null;
  // The months the Billing tab offers.
  months: readonly string[];
}

// §4.2: a selection value not in the loaded data, a Billing project not in
// the projects file and a month not offered are dropped. Until the data is
// loaded nothing but the month can be told. The same route comes back when
// nothing needs correcting.
export function correctedDashboard(route: DashboardRoute, { fieldValues, projectIds, months }: DashboardFacts): DashboardRoute {
  const selections = fieldValues ? knownSelections(route.selections, fieldValues) : route.selections;
  const tab = route.tab.id === "billing" ? knownBilling(route.tab, projectIds, months) : route.tab;
  return selections === route.selections && tab === route.tab ? route : { ...route, selections, tab };
}

function knownSelections(selections: Selections, fieldValues: ReadonlyMap<string, ReadonlySet<string>>): Selections {
  let changed = false;
  const kept: Partial<Record<SelectionField, readonly string[]>> = {};
  for (const [field, values] of Object.entries(selections) as [SelectionField, readonly string[]][]) {
    const known = values.filter((value) => fieldValues.get(field)?.has(value));
    if (known.length !== values.length) changed = true;
    if (known.length > 0) kept[field] = known;
  }
  return changed ? kept : selections;
}

type BillingTab = Extract<DashboardRoute["tab"], { id: "billing" }>;

function knownBilling(tab: BillingTab, projectIds: readonly string[] | null, months: readonly string[]): BillingTab {
  const dropProject = tab.project !== undefined && projectIds !== null && !projectIds.includes(tab.project);
  const dropMonth = tab.month !== undefined && !months.includes(tab.month);
  if (!dropProject && !dropMonth) return tab;
  return {
    id: "billing",
    ...(tab.project === undefined || dropProject ? {} : { project: tab.project }),
    ...(tab.month === undefined || dropMonth ? {} : { month: tab.month }),
  };
}

// §4.2, last row: the selections a write leaves out of the address because
// it would pass its limit (wiredRoute), keyed by the route it does write.
// Null when the route holds them.
export interface HeldSelections {
  key: string;
  selections: Selections;
}

export function heldSelectionsFor(next: DashboardRoute): HeldSelections | null {
  const written = wiredRoute(next);
  return written === next ? null : { key: formatRoute(written), selections: next.selections };
}

// The dashboard's own selection Back (§7: browser Back does not undo a
// selection). It belongs to one range and to the selections it last made;
// once the route shows others (Back, a link, a new range) it starts over.
export interface SelectionTrail extends SelectionHistory {
  range: DayRange;
}

export function selectionHistoryOf(trail: SelectionTrail | null, range: DayRange, present: Selections): SelectionHistory {
  const listBox = listBoxSelectionsOf(present);
  const kept = trail !== null && trail.range === range && sameSelections(trail.present, listBox);
  return { past: kept ? trail.past : [], present: listBox };
}
