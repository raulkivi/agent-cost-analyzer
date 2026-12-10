// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { expect } from "vitest";
import type { RoundUsage, TokenCount, Turn, TurnInspectorDetail } from "@agent-cost-analyzer/domain";
import type { LogProvider } from "../data-sources/log-providers/log-provider.js";

// Ledger v2 task 6.3: the rule every provider's turn inspector keeps. The
// rounds plus the usage outside them make the turn's own figures: `ownUsage`
// when subagent runs are folded into the turn (the runs are no round of the
// main agent), otherwise the turn's usage.

const FIGURES = ["uncachedInput", "cacheWrite", "cacheRead", "tool", "vision", "reasoning", "output", "costAiCredits", "extendedCacheWrite", "reportedCostUsd"] as const;
// Fractions summed in another order may differ in the last bits; tokens are integers and must match exactly.
const MONEY_FIGURES = new Set<string>(["costAiCredits", "reportedCostUsd"]);
const MONEY_TOLERANCE = 1e-9;

type Figure = (typeof FIGURES)[number];

function ownFiguresOf(turn: Turn): Partial<Record<Figure, TokenCount>> {
  return turn.usage.ownUsage ?? turn.usage;
}

function expectSum(figure: Figure, sum: number, target: number, where: string): void {
  if (MONEY_FIGURES.has(figure)) {
    expect(Math.abs(sum - target), `${where}: ${figure}`).toBeLessThanOrEqual(MONEY_TOLERANCE * Math.max(1, Math.abs(target)));
  } else {
    expect(sum, `${where}: ${figure}`).toBe(target);
  }
}

export function expectRoundUsageToSumToTurn(detail: TurnInspectorDetail, turn: Turn, where = `turn ${turn.index}`): void {
  const usages = detail.rounds.map((round) => round.usage);
  expect(usages.every((usage) => usage !== undefined), `${where}: every round carries usage`).toBe(true);
  // Rounds unknown as a whole (e.g. an Agent Host turn whose event log is missing).
  if (detail.unavailableReason !== undefined) return;
  const own = ownFiguresOf(turn);
  const outside = detail.usageOutsideRounds?.usage;
  for (const figure of FIGURES) {
    const target = own[figure];
    const parts: (TokenCount | undefined)[] = [...(usages as RoundUsage[]).map((usage) => usage[figure]), ...(outside ? [outside[figure]] : [])];
    if (target === undefined) {
      // The turn doesn't record this optional figure, so no round may claim it.
      expect(parts.every((part) => part === undefined || !part.known), `${where}: ${figure} is not recorded for the turn`).toBe(true);
      continue;
    }
    const knownSum = parts.reduce((sum, part) => sum + (part?.known ? part.value : 0), 0);
    if (parts.length === 0) {
      // No model request shown: the turn's figure is unknown or nothing.
      if (target.known) expectSum(figure, 0, target.value, where);
      continue;
    }
    if (parts.every((part) => part?.known)) {
      expect(target.known, `${where}: ${figure} is known for every round, so for the turn`).toBe(true);
      if (target.known) expectSum(figure, knownSum, target.value, where);
    } else if (target.known) {
      expect(knownSum, `${where}: ${figure}'s known rounds stay within the turn`).toBeLessThanOrEqual(target.value + MONEY_TOLERANCE);
    }
  }
}

// Every turn of every session the provider lists.
export async function expectProviderRoundUsageToSumToTurns(provider: LogProvider): Promise<number> {
  let checkedTurns = 0;
  for (const summary of await provider.listSessions()) {
    const session = await provider.readSession(summary.id);
    for (const turn of session?.turns ?? []) {
      const detail = await provider.readTurnDetail(summary.id, turn.index);
      expect(detail, `${summary.id} turn ${turn.index} has a detail`).not.toBeNull();
      expectRoundUsageToSumToTurn(detail!, turn, `${summary.id} turn ${turn.index}`);
      checkedTurns += 1;
    }
  }
  return checkedTurns;
}
