// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import {
  AI_CREDIT_CONVERSION_NOTE,
  costFigureFor,
  costInCurrency,
  isTurnRow,
  modelDisplayName,
  splitByModel,
  splitByVendor,
  sumCostFigures,
  costBasisTotals,
  type BasisCoverage,
  type CostBasisTotals,
  type CostBasisChoice,
  type CostBreakdownRow,
  type CostCurrencyChoice,
  type CostSeriesGroupBy,
  type CostTotal,
  type PricingMode,
} from "@agent-cost-analyzer/domain";
import { keyMatches, redactRepositoryKey } from "../cost-attribution/repository-key-privacy.js";
import type { CostCube, CostCubeRow } from "./cost-cube.js";

// Shared, pure aggregation over cost-cube rows for the step 15.7 builders
// (time series, compare, project). Unknown figures are never summed as 0;
// every total carries its coverage.

// How a view chooses and states its figures (plan §5 D3, §6.2, D2).
export interface CostView {
  basis: CostBasisChoice;
  pricing: PricingMode;
  currency: CostCurrencyChoice;
}

export function viewFields(view: CostView) {
  return { basis: view.basis, pricing: view.pricing, currency: view.currency, conversion: conversionText(view.currency) };
}

function conversionText(currency: CostCurrencyChoice): string {
  return currency === "usd" ? `Every amount is in USD: AI Credits converted at ${AI_CREDIT_CONVERSION_NOTE}` : AI_CREDIT_CONVERSION_NOTE;
}

// Spend between turns adds to the amounts, never to the turns it covers.
export function viewTotal(rows: readonly CostCubeRow[], view: Pick<CostView, "basis" | "currency">): CostTotal {
  const figures = (selected: readonly CostCubeRow[]) => selected.map((row) => costFigureFor(row.cost, view.basis));
  const between = rows.filter((row) => !isTurnRow(row));
  return costInCurrency(sumCostFigures(figures(rows.filter(isTurnRow)), figures(between)), view.currency);
}

export function coverageOf(rows: readonly CostCubeRow[]): BasisCoverage {
  const turns = rows.filter(isTurnRow);
  const of = (basis: CostBasisChoice) => ({ turns: turns.length, knownTurns: turns.filter((row) => costFigureFor(row.cost, basis).known).length });
  return { preferred: of("preferred"), billed: of("billed"), reported: of("reported"), priced: of("priced") };
}

export function sessionCount(rows: readonly CostCubeRow[]): number {
  return new Set(rows.map((row) => row.sessionKey)).size;
}

// Step 10.19: distinct turns, so a turn split into several models' parts
// (splitByModel) still counts once; spend between turns is no turn.
export function turnCount(rows: readonly CostCubeRow[]): number {
  return new Set(rows.filter(isTurnRow).map((row) => row.turnKey)).size;
}

// Per-basis totals over turns, with spend between turns in the amounts only.
export function basisTotalsOf(rows: readonly CostCubeRow[]): CostBasisTotals {
  return costBasisTotals(rows.filter(isTurnRow).map((row) => row.cost), rows.filter((row) => !isTurnRow(row)).map((row) => row.cost));
}

// Keep the rows dated inside [since, until] (inclusive ISO dates).
export function inDateRange(rows: readonly CostCubeRow[], since?: string, until?: string): CostCubeRow[] {
  return rows.filter((row) => (since === undefined || row.date >= since) && (until === undefined || row.date <= until));
}

// The cube with only the rows dated inside [since, until].
export function restrictToDates(cube: CostCube, since?: string, until?: string): CostCube {
  return { ...cube, rows: inDateRange(cube.rows, since, until) };
}

export interface GroupKey {
  key: string | null;
  reason?: string;
}

// What a grouping reads from a row, how it labels a key, and what it calls
// the unknown bucket. Repository keys are always redacted (§10.1.5): local
// keys become the folder's name, in HTTP and MCP alike. Step 10.19: `rowsOf`
// splits a turn into the parts the grouping keys (one per model or vendor
// its cost lines used), so each subagent run's model gets its share.
export interface Grouping {
  rowsOf(row: CostCubeRow): CostCubeRow[];
  keyOf(row: CostCubeRow): GroupKey;
  matches(row: CostCubeRow, id: string): boolean;
  outputKey(key: string): string;
  label(key: string): string;
  unknownLabel: string;
}

// A turn as its one part, for groupings no cost line changes.
export const wholeRow = (row: CostCubeRow): CostCubeRow[] => [row];

export function groupingFor(groupBy: CostSeriesGroupBy, cube: Pick<CostCube, "projectName" | "vendorLabel">): Grouping {
  switch (groupBy) {
    case "repository":
      return {
        rowsOf: wholeRow,
        keyOf: (row) => ({ key: row.repositoryKey, ...(row.unattributedReason ? { reason: row.unattributedReason } : {}) }),
        matches: (row, id) => row.repositoryKey !== null && keyMatches(row.repositoryKey, id),
        outputKey: redactRepositoryKey,
        label: redactRepositoryKey,
        unknownLabel: "Unattributed",
      };
    case "project":
      return {
        rowsOf: wholeRow,
        keyOf: (row) => ({ key: row.projectId }),
        matches: (row, id) => row.projectId === id,
        outputKey: (key) => key,
        label: (key) => cube.projectName(key),
        unknownLabel: "No project",
      };
    case "vendor":
      return {
        rowsOf: splitByVendor,
        keyOf: (row) => ({ key: row.vendorId, ...(row.vendorUnknownReason ? { reason: row.vendorUnknownReason } : {}) }),
        matches: (row, id) => row.vendorId === id,
        outputKey: (key) => key,
        label: (key) => cube.vendorLabel(key),
        unknownLabel: "Unknown vendor",
      };
    default:
      return {
        rowsOf: splitByModel,
        keyOf: (row) => ({ key: row.model }),
        matches: (row, id) => row.model === id,
        outputKey: (key) => key,
        // The placeholder for spend between turns reads "Between turns".
        label: modelDisplayName,
        unknownLabel: "Unknown model",
      };
  }
}

export interface RowGroup {
  key: string | null; // as output (redacted)
  label: string;
  reason?: string;
  rows: CostCubeRow[];
}

// One group per value; known values by the view's USD total (descending),
// then key; the unknown bucket last. Grouping is by the full key, so two
// local repositories with one folder name stay two groups.
export function groupRows(rows: readonly CostCubeRow[], grouping: Grouping, view: Pick<CostView, "basis" | "currency">): RowGroup[] {
  const groups = new Map<string | null, { reason?: string; rows: CostCubeRow[] }>();
  for (const row of rows.flatMap((turn) => grouping.rowsOf(turn))) {
    const { key, reason } = grouping.keyOf(row);
    const group = groups.get(key) ?? { ...(reason ? { reason } : {}), rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups]
    .map(([key, group]) => ({
      key: key === null ? null : grouping.outputKey(key),
      label: key === null ? grouping.unknownLabel : grouping.label(key),
      ...(key === null && group.reason ? { reason: group.reason } : {}),
      rows: group.rows,
      usd: viewTotal(group.rows, view).usd,
      sortKey: key ?? "",
    }))
    .sort((a, b) => {
      if ((a.key === null) !== (b.key === null)) return a.key === null ? 1 : -1;
      return (b.usd ?? -1) - (a.usd ?? -1) || a.sortKey.localeCompare(b.sortKey);
    })
    .map(({ key, label, reason, rows: groupRows }) => ({ key, label, ...(reason ? { reason } : {}), rows: groupRows }));
}

// The rows each asked-for id matches, in the order asked.
export function groupsForIds(rows: readonly CostCubeRow[], ids: readonly string[], grouping: Grouping): RowGroup[] {
  const parts = rows.flatMap((turn) => grouping.rowsOf(turn));
  return ids.map((id) => {
    const matching = parts.filter((row) => grouping.matches(row, id));
    const key = grouping.outputKey(id);
    return { key, label: grouping.label(id), rows: matching };
  });
}

export function breakdownRow(group: RowGroup, view: Pick<CostView, "basis" | "currency">): CostBreakdownRow {
  return {
    key: group.key,
    label: group.label,
    ...(group.reason ? { reason: group.reason } : {}),
    sessions: sessionCount(group.rows),
    turns: turnCount(group.rows),
    cost: viewTotal(group.rows, view),
    coverage: coverageOf(group.rows),
  };
}
