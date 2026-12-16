// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { BetweenTurnsSpend, Turn } from "@agent-cost-analyzer/domain";
import { betweenTurnsAmountText } from "@agent-cost-analyzer/ui-kit/lib/between-turns-text";
import { isFailedStatus } from "@agent-cost-analyzer/domain";

// One KPI tile's text: the value, plus a coverage note when only some turns
// had the data. A value nothing supports reads "unknown", never 0
// (constraint 6).
export interface Kpi {
  value: string;
  note?: string;
}

export interface SessionKpis {
  aiCredits: Kpi;
  cacheRead: Kpi;
  turns: Kpi;
  toolCalls: Kpi;
}

function coverage(knownCount: number, total: number): string | undefined {
  return knownCount > 0 && knownCount < total ? `${knownCount} of ${total} turns known` : undefined;
}

function withNote(value: string, note: string | undefined): Kpi {
  return note ? { value, note } : { value };
}

// The narrow layout's 2×2 KPIs for one session (mock-up board 4).
// Agent Host: the total is the turns' sum plus the spend between turns, which
// no turn holds; the note says how much of the total that is.
export function sessionKpis(turns: Turn[], betweenTurnsSpend?: Pick<BetweenTurnsSpend, "aiCredits">): SessionKpis {
  const costs = turns.flatMap((turn) => (turn.usage.costAiCredits.known ? [turn.usage.costAiCredits.value] : []));
  // A total is only a total when every turn's cost is in it.
  const aiCredits =
    turns.length > 0 && costs.length === turns.length
      ? withNote(
          (costs.reduce((sum, cost) => sum + cost, 0) + (betweenTurnsSpend?.aiCredits ?? 0)).toFixed(2),
          betweenTurnsSpend ? `incl. ${betweenTurnsAmountText(betweenTurnsSpend.aiCredits)} between turns` : undefined,
        )
      : withNote("unknown", coverage(costs.length, turns.length));

  let reads = 0;
  let input = 0;
  let inputKnown = 0;
  for (const { usage } of turns) {
    if (!usage.uncachedInput.known || !usage.cacheRead.known) continue;
    inputKnown++;
    reads += usage.cacheRead.value;
    input += usage.uncachedInput.value + usage.cacheRead.value + (usage.cacheWrite.known ? usage.cacheWrite.value : 0);
  }
  const cacheRead =
    inputKnown > 0 && input > 0
      ? withNote(`${Math.round((reads / input) * 100)}%`, coverage(inputKnown, turns.length))
      : { value: "unknown" };

  const calls = turns.flatMap((turn) => turn.toolCalls);
  const failed = calls.filter((call) => call.outcome && isFailedStatus(call.outcome.status)).length;

  return {
    aiCredits,
    cacheRead,
    turns: { value: String(turns.length) },
    toolCalls: { value: failed > 0 ? `${calls.length} · ${failed} failed` : String(calls.length) },
  };
}
