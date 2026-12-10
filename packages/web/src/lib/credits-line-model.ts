// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { lines, unknown, known, type Datum, type LinesModel } from "@agent-cost-analyzer/charts-core";
import type { Turn } from "@agent-cost-analyzer/domain";

// A turn's AI Credits as a chart-core point (W01): known credits are known,
// credits the log does not record are unknown with the log's own reason, so
// the sparkline breaks there instead of drawing the turn as 0.
function datumOf(turn: Turn): Datum {
  const credits = turn.usage.costAiCredits;
  return credits.known ? known(credits.value) : unknown(credits.reason);
}

// A turn's period key is its place in the session, not its index, so a
// session whose indexes repeat still has distinct points; the label is the index.
export function aiCreditsLineModel(turns: readonly Turn[]): LinesModel {
  return lines({
    title: "AI Credits per turn",
    unit: "AI_CREDITS",
    periodLabel: "Turn",
    periods: turns.map((turn, position) => ({ key: String(position), label: String(turn.index) })),
    series: [{ key: "ai-credits", label: "AI Credits", data: turns.map(datumOf) }],
  });
}
