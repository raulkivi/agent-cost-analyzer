// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { RoundUsage, TokenCount } from "@agent-cost-analyzer/domain";
import { formatAiCreditsValue } from "./format-ai-credits.js";
import { formatTokenTotal } from "./subagent-priced.js";

export const PER_ROUND_USAGE_UNKNOWN = "per-round usage unknown";

export interface RoundUsageFigureView {
  label: string;
  text: string;
  unknown: boolean;
  // Why the figure is unknown; set only when it is.
  reason?: string;
}

export type RoundUsageView =
  | { kind: "unavailable"; text: string }
  | { kind: "figures"; figures: RoundUsageFigureView[] };

type Figure = "uncachedInput" | "cacheWrite" | "cacheRead" | "reasoning" | "output" | "costAiCredits";

// No priced cost per round (owner decision, 2026-12-10); tool and vision
// tokens stay in the turn's own figures.
const FIGURES: readonly { figure: Figure; label: string; format: (value: number) => string }[] = [
  { figure: "uncachedInput", label: "Uncached input", format: formatTokenTotal },
  { figure: "cacheWrite", label: "Cache write", format: formatTokenTotal },
  { figure: "cacheRead", label: "Cache read", format: formatTokenTotal },
  { figure: "reasoning", label: "Reasoning", format: formatTokenTotal },
  { figure: "output", label: "Output", format: formatTokenTotal },
  { figure: "costAiCredits", label: "AI Credits", format: formatAiCreditsValue },
];

function figureView(label: string, count: TokenCount, format: (value: number) => string): RoundUsageFigureView {
  if (!count.known) return { label, text: "unknown", unknown: true, reason: count.reason };
  return { label, text: count.estimated ? `${format(count.value)} (estimated)` : format(count.value), unknown: false };
}

// A round without usage is unknown as a whole: never a row of zeros.
export function roundUsageView(usage: RoundUsage | undefined): RoundUsageView {
  if (!usage) return { kind: "unavailable", text: PER_ROUND_USAGE_UNKNOWN };
  return {
    kind: "figures",
    figures: FIGURES.map(({ figure, label, format }) => figureView(label, usage[figure], format)),
  };
}
