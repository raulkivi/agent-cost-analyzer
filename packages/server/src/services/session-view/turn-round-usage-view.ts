// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { summarizeRoundUsage, type RoundUsage, type TokenCount, type TurnInspectorDetail, type TurnViewRoundUsage } from "@agent-cost-analyzer/domain";

// Ledger v2 task 6.3: a turn's per-round usage for the MCP get_turn tool.
// Everything returned enters the client model's context, so figures are
// plain numbers (null when unknown, never 0), each reason is listed once,
// and a long turn keeps its first rounds. Pure.

export const MAX_TURN_VIEW_ROUNDS = 100;

const NO_ROUND_USAGE_REASON = "This round's usage wasn't read.";

type RoundFigures = Omit<TurnViewRoundUsage["rounds"][number], "index">;

function figuresOf(usage: RoundUsage | undefined, reasons: Set<string>): RoundFigures {
  const value = (count: TokenCount | undefined): number | null => {
    if (count?.known) return count.value;
    reasons.add(count?.reason ?? NO_ROUND_USAGE_REASON);
    return null;
  };
  const counts = usage ? [usage.uncachedInput, usage.cacheWrite, usage.cacheRead, usage.reasoning, usage.output, usage.costAiCredits, usage.reportedCostUsd] : [];
  return {
    model: usage?.model ?? "unknown",
    uncachedInput: value(usage?.uncachedInput),
    cacheWrite: value(usage?.cacheWrite),
    cacheRead: value(usage?.cacheRead),
    reasoning: value(usage?.reasoning),
    output: value(usage?.output),
    aiCredits: value(usage?.costAiCredits),
    ...(usage?.reportedCostUsd ? { reportedCostUsd: value(usage.reportedCostUsd) } : {}),
    estimated: counts.some((count) => count?.known === true && count.estimated === true),
  };
}

export function buildTurnRoundUsageView(detail: TurnInspectorDetail): TurnViewRoundUsage {
  const reasons = new Set<string>();
  const usages = detail.rounds.map((round) => round.usage);
  const rounds = detail.rounds.slice(0, MAX_TURN_VIEW_ROUNDS).map((round) => ({ index: round.request.index, ...figuresOf(round.usage, reasons) }));
  const outside = detail.usageOutsideRounds;
  return {
    rounds,
    totalRounds: detail.rounds.length,
    truncated: detail.rounds.length > MAX_TURN_VIEW_ROUNDS,
    totals: summarizeRoundUsage(usages),
    ...(outside ? { outsideRounds: { records: outside.records, reason: outside.reason, ...figuresOf(outside.usage, reasons) } } : {}),
    unavailableReasons: [...reasons],
  };
}
