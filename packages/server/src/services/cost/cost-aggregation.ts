// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import {
  costBasisTotals,
  isTurnRow,
  preferredCostFigure,
  sumCostFigures,
  type CostBasisTotals,
  type CostFigures,
  type CostMeasures,
  type CostRanking,
  type InsightTurnRow,
  type MeasureTotal,
  type TurnCostFigures,
} from "@agent-cost-analyzer/domain";

// Shared, pure aggregation over flat turn rows (the dashboard's
// InsightTurnRow shape) for the session and cross-session cost builders
// (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/mcp-tools-v2.md §4.1). Unknown figures are null and are never
// summed as 0; every total reports how many turns it covers.

export type TurnFigures = Pick<
  InsightTurnRow,
  "uncachedInput" | "cacheWrite" | "cacheRead" | "reasoning" | "output" | "aiCredits" | "estimated" | "cost" | "betweenTurns"
>;

// A session's spend between turns (Agent Host) is a row too: money totals
// count it, turn counts, coverage, token measures and rankings don't.
function partition<T extends Pick<TurnFigures, "betweenTurns">>(rows: readonly T[]): { turns: T[]; between: T[] } {
  return { turns: rows.filter(isTurnRow), between: rows.filter((row) => !isTurnRow(row)) };
}

// The rows' AI Credits spent between turns; 0 when none.
export function betweenTurnsAiCredits(rows: readonly Pick<TurnFigures, "betweenTurns" | "aiCredits">[]): number {
  return partition(rows).between.reduce((sum, row) => sum + (row.aiCredits ?? 0), 0);
}

// Per-basis totals with turn coverage; spend between turns adds to the amounts only.
export function costTotalsOf(rows: readonly Pick<TurnFigures, "betweenTurns" | "cost">[]): CostBasisTotals {
  const { turns, between } = partition(rows);
  return costBasisTotals(turns.map(costOf), between.map(costOf));
}

const NOT_COMPUTED = { known: false as const, reason: "This row carries no cost figures (it predates step 15.6)." };
const NO_FIGURES: TurnCostFigures = { billed: NOT_COMPUTED, reported: NOT_COMPUTED, priced: NOT_COMPUTED };

// Step 15.6: a row's three cost bases; every basis unknown when absent.
export function costOf(turn: Pick<TurnFigures, "cost">): TurnCostFigures {
  return turn.cost ?? NO_FIGURES;
}

type Measure = (turn: TurnFigures) => number | null;

// uncached + cache write + cache read; null unless all three are known.
export function inputTokensOf(turn: TurnFigures): number | null {
  const { uncachedInput, cacheWrite, cacheRead } = turn;
  return uncachedInput === null || cacheWrite === null || cacheRead === null ? null : uncachedInput + cacheWrite + cacheRead;
}

function sumKnown(turns: readonly TurnFigures[], measure: Measure): { value: number | null; knownTurns: number; estimated: boolean } {
  let value: number | null = null;
  let knownTurns = 0;
  let estimated = false;
  for (const turn of turns) {
    const figure = measure(turn);
    if (figure !== null) {
      value = (value ?? 0) + figure;
      knownTurns += 1;
      estimated ||= turn.estimated;
    }
  }
  return { value, knownTurns, estimated };
}

export function measureTotal(turns: readonly TurnFigures[], measure: Measure): MeasureTotal {
  return { ...sumKnown(turns, measure), turns: turns.length };
}

// Token measures over the turns; AI Credits also add the spend between turns
// to the value, never to knownTurns or turns.
export function costMeasures(rows: readonly TurnFigures[]): CostMeasures {
  const { turns, between } = partition(rows);
  const aiCredits = measureTotal(turns, (t) => t.aiCredits);
  const extra = between.filter((row) => row.aiCredits !== null);
  return {
    uncachedInput: measureTotal(turns, (t) => t.uncachedInput),
    cacheWrite: measureTotal(turns, (t) => t.cacheWrite),
    cacheRead: measureTotal(turns, (t) => t.cacheRead),
    inputTokens: measureTotal(turns, inputTokensOf),
    reasoning: measureTotal(turns, (t) => t.reasoning),
    output: measureTotal(turns, (t) => t.output),
    aiCredits: extra.length === 0 ? aiCredits : { ...aiCredits, value: (aiCredits.value ?? 0) + betweenTurnsAiCredits(extra) },
  };
}

// cache read ÷ input tokens, over turns whose input is fully known.
export function cacheHitRatio(rows: readonly TurnFigures[]): number | null {
  let read = 0;
  let input = 0;
  for (const turn of rows.filter(isTurnRow)) {
    const turnInput = inputTokensOf(turn);
    if (turnInput !== null) {
      read += turn.cacheRead ?? 0;
      input += turnInput;
    }
  }
  return input > 0 ? read / input : null;
}

export function costFigures(rows: readonly TurnFigures[]): CostFigures {
  const { turns, between } = partition(rows);
  return {
    turns: turns.length,
    inputTokens: sumKnown(turns, inputTokensOf).value,
    output: sumKnown(turns, (t) => t.output).value,
    aiCredits: sumKnown(rows, (t) => t.aiCredits).value,
    cost: sumCostFigures(
      turns.map((turn) => preferredCostFigure(costOf(turn))),
      between.map((row) => preferredCostFigure(costOf(row))),
    ),
  };
}

// AI Credits only when every turn has them — otherwise a ranking would
// silently favour whichever provider happens to record credits.
export function rankingFor(rows: readonly TurnFigures[]): CostRanking {
  const turns = rows.filter(isTurnRow);
  return turns.length > 0 && turns.every((turn) => turn.aiCredits !== null) ? "aiCredits" : "inputTokens";
}

export function byCostDescending(ranking: CostRanking) {
  const value = (item: Pick<CostFigures, "inputTokens" | "aiCredits">) => item[ranking] ?? Number.NEGATIVE_INFINITY;
  return (a: Pick<CostFigures, "inputTokens" | "aiCredits">, b: Pick<CostFigures, "inputTokens" | "aiCredits">) => value(b) - value(a);
}

export function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) {
      group.push(item);
    } else {
      groups.set(key, [item]);
    }
  }
  return groups;
}
