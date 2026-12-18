// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { bars, columnsOverTime, fromCoverage, type BarsModel, type ColumnsOverTimeModel } from "@agent-cost-analyzer/charts-core";
import {
  costFigureFor,
  holdsBetweenTurns,
  isFailedStatus,
  isTurnRow,
  splitByModel,
  sumCostFigures,
  type CostBasisChoice,
  type CostTotal,
  type TurnCostFigures,
  type FindingSeverity,
  type InsightFinding,
  type InsightSessionRow,
  type InsightToolCallRow,
  type InsightTurnRow,
} from "@agent-cost-analyzer/domain";

import { formatUsd } from "../ai-credits-usd.js";

// KPI and chart maths over the *possible* rows of the current selection.
// Unknown figures (null) are never summed as 0: every total carries its
// coverage so the UI can say "k of n known" (constraint 6).

export interface Coverage {
  total: number;
  known: number;
  count: number;
}

export interface InsightRowsView {
  sessions: InsightSessionRow[];
  turns: InsightTurnRow[];
  toolCalls: InsightToolCallRow[];
  findings: InsightFinding[];
}

export function sumWithCoverage<T>(rows: readonly T[], pick: (row: T) => number | null): Coverage {
  let total = 0;
  let known = 0;
  for (const row of rows) {
    const value = pick(row);
    if (value !== null) {
      total += value;
      known += 1;
    }
  }
  return { total, known, count: rows.length };
}

// Spend between turns (owner's decisions, 2026-12-16): an Agent Host
// session's AI Credits that no turn holds arrive as one flagged row. Money
// counts it; turn counts, token measures and coverage do not.
function splitBetweenTurns(rows: readonly InsightTurnRow[]): { turns: InsightTurnRow[]; between: InsightTurnRow[] } {
  return { turns: rows.filter(isTurnRow), between: rows.filter((row) => !isTurnRow(row)) };
}

// AI Credits over the turns, with their coverage, plus the spend between turns.
function aiCreditsCoverage(rows: readonly InsightTurnRow[]): Coverage {
  const { turns, between } = splitBetweenTurns(rows);
  const coverage = sumWithCoverage(turns, (turn) => turn.aiCredits);
  return { ...coverage, total: between.reduce((sum, row) => sum + (row.aiCredits ?? 0), coverage.total) };
}

export interface InsightKpis {
  sessions: number;
  turns: number;
  aiCredits: Coverage;
  output: Coverage;
  // cache read ÷ all input, over turns whose three input figures are known
  cacheHitRatio: number | null;
  toolCalls: number;
  failed: number;
  knownOutcomes: number;
  failureRate: number | null;
  securityFindings: number;
  securityFindingsBySeverity: Record<FindingSeverity, number>;
}

export function cacheHitRatio(turns: readonly InsightTurnRow[]): number | null {
  let read = 0;
  let input = 0;
  for (const turn of turns) {
    if (turn.uncachedInput !== null && turn.cacheWrite !== null && turn.cacheRead !== null) {
      read += turn.cacheRead;
      input += turn.uncachedInput + turn.cacheWrite + turn.cacheRead;
    }
  }
  return input > 0 ? read / input : null;
}

export function computeKpis(view: InsightRowsView): InsightKpis {
  const knownOutcomes = view.toolCalls.filter((call) => call.status !== "unknown");
  const failed = knownOutcomes.filter((call) => isFailedStatus(call.status)).length;
  const securityFindings = view.findings.filter((finding) => finding.kind === "security");
  const securityFindingsBySeverity: Record<FindingSeverity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const finding of securityFindings) {
    securityFindingsBySeverity[finding.severity] += 1;
  }
  const turns = view.turns.filter(isTurnRow);
  return {
    sessions: view.sessions.length,
    turns: turns.length,
    aiCredits: aiCreditsCoverage(view.turns),
    output: sumWithCoverage(turns, (turn) => turn.output),
    cacheHitRatio: cacheHitRatio(turns),
    toolCalls: view.toolCalls.length,
    failed,
    knownOutcomes: knownOutcomes.length,
    failureRate: knownOutcomes.length > 0 ? failed / knownOutcomes.length : null,
    securityFindings: securityFindings.length,
    securityFindingsBySeverity,
  };
}

function groupBy<T>(rows: readonly T[], keyOf: (row: T) => string | undefined): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    if (key !== undefined) {
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
  }
  return groups;
}

export function aiCreditsByDay(
  sessions: readonly InsightSessionRow[],
  turns: readonly InsightTurnRow[],
): ({ date: string } & Coverage)[] {
  const dateOf = new Map(sessions.map((session) => [session.key, session.date]));
  return [...groupBy(turns, (turn) => dateOf.get(turn.sessionKey))]
    .map(([date, dayTurns]) => ({ date, ...aiCreditsCoverage(dayTurns) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

// The days as a columns-over-time model: a day with no known figure is an
// unknown period (a gap labeled "unknown"), never left out and never 0; a
// partly known day keeps its coverage (a remainder marker). The days are
// those with turns; idle days stay off the axis (charts-core.md §8, decision 3).
export function aiCreditsByDayModel(days: readonly ({ date: string } & Coverage)[]): ColumnsOverTimeModel {
  return columnsOverTime({
    title: "AI Credits by day",
    unit: "AI_CREDITS",
    periodLabel: "Day",
    valueLabel: "AI Credits",
    columns: days.map((day) => ({
      period: { key: day.date, label: day.date.slice(5) },
      datum: fromCoverage({ value: day.known > 0 ? day.total : null, known: day.known, total: day.count, reason: "No AI Credits recorded for these turns" }),
    })),
  });
}

export const TOKEN_KINDS = ["uncachedInput", "cacheWrite", "cacheRead", "reasoning", "output"] as const;
export type TokenKind = (typeof TOKEN_KINDS)[number];

// Step 10.19: by each cost line's model, so a subagent run's tokens count under its own model.
// Each type carries its coverage (how many of the model's turns report it):
// a type no turn reports is unknown, never 0 (constraint 6).
export function tokensByModel(turns: readonly InsightTurnRow[]): ({ model: string } & Record<TokenKind, Coverage>)[] {
  return [...groupBy(turns.filter(isTurnRow).flatMap(splitByModel), (turn) => turn.model)]
    .map(([model, modelTurns]) => ({
      model,
      ...(Object.fromEntries(TOKEN_KINDS.map((kind) => [kind, sumWithCoverage(modelTurns, (turn) => turn[kind])])) as Record<TokenKind, Coverage>),
    }))
    .sort((a, b) => totalTokens(b) - totalTokens(a));
}

// The tokens per model as a bars model: a type known for every turn is a
// known part, one known for some turns is partial (a remainder marker and
// "n of m turns known"), and one no turn reports is unknown.
export function tokensByModelBars(rows: readonly ({ model: string } & Record<TokenKind, Coverage>)[], series: readonly { key: TokenKind; label: string }[]): BarsModel {
  return bars({
    title: "Tokens by model",
    unit: "tokens",
    categoryLabel: "Category", // today's header; a rename is not part of W11's §7 row
    series,
    // The five types count the same turns: their coverage is not the model's.
    partsOverlap: true,
    rows: rows.map((row) => ({
      key: row.model,
      label: row.model,
      parts: series.map(({ key, label }) => ({
        series: key,
        datum: fromCoverage({ value: row[key].known > 0 ? row[key].total : null, known: row[key].known, total: row[key].count, reason: `No ${label.toLowerCase()} tokens recorded for this model's turns` }),
      })),
    })),
  });
}

function totalTokens(row: Record<TokenKind, Coverage>): number {
  return TOKEN_KINDS.reduce((sum, kind) => sum + row[kind].total, 0);
}

export function toolCallsByTool(
  calls: readonly InsightToolCallRow[],
): { name: string; succeeded: number; failed: number; unknown: number }[] {
  return [...groupBy(calls, (call) => call.name)]
    .map(([name, toolCalls]) => ({
      name,
      succeeded: toolCalls.filter((call) => call.status === "success").length,
      failed: toolCalls.filter((call) => isFailedStatus(call.status)).length,
      unknown: toolCalls.filter((call) => call.status === "unknown").length,
    }))
    .sort((a, b) => b.succeeded + b.failed + b.unknown - (a.succeeded + a.failed + a.unknown) || a.name.localeCompare(b.name));
}

export function countBy<T>(rows: readonly T[], keyOf: (row: T) => string | undefined): { key: string; count: number }[] {
  return [...groupBy(rows, keyOf)]
    .map(([key, group]) => ({ key, count: group.length }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

export function topSessionsByCredits(
  sessions: readonly InsightSessionRow[],
  turns: readonly InsightTurnRow[],
  limit: number,
): { session: InsightSessionRow; aiCredits: Coverage; turns: number }[] {
  const turnsBySession = groupBy(turns, (turn) => turn.sessionKey);
  return sessions
    .map((session) => {
      const sessionTurns = turnsBySession.get(session.key) ?? [];
      return { session, aiCredits: aiCreditsCoverage(sessionTurns), turns: sessionTurns.filter(isTurnRow).length };
    })
    .sort((a, b) => b.aiCredits.total - a.aiCredits.total || b.turns - a.turns)
    .slice(0, limit);
}

// Step 15.6 (plan §5, D3): the rows' cost at one basis ("preferred": each
// turn's billed, else reported, else priced), per currency with coverage.
// A row without figures counts as unknown on every basis, never 0.
const NOT_COMPUTED = { known: false as const, reason: "No cost figures for this turn." };
const NO_FIGURES: TurnCostFigures = { billed: NOT_COMPUTED, reported: NOT_COMPUTED, priced: NOT_COMPUTED };

export function costTotalFor(rows: readonly InsightTurnRow[], basis: CostBasisChoice): CostTotal {
  const { turns, between } = splitBetweenTurns(rows);
  const figureOf = (row: InsightTurnRow) => costFigureFor(row.cost ?? NO_FIGURES, basis);
  return sumCostFigures(turns.map(figureOf), between.map(figureOf));
}

// Each currency in its own unit, never added together: "0.50 AI Credits + $0.70".
export function formatCostTotal(total: CostTotal): string {
  if (total.knownTurns === 0 && !holdsBetweenTurns(total)) return "—";
  return total.amounts
    .map((amount) => (amount.currency === "AI_CREDITS" ? `${amount.amount.toFixed(2)} AI Credits` : formatUsd(amount.amount)))
    .join(" + ");
}
