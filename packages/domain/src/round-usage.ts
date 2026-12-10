// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { z } from "zod";
import { tokenCountSchema, unavailableTokenCount, type TokenCount } from "./token-count.js";
import { ownTurnUsageSchema, type TurnUsage } from "./turn-usage.js";

// Ledger v2 task 6.3: what one round (one model request of a turn) used. The
// figures are a turn's own figures, so a round and its turn line up figure by
// figure. A figure the log keeps only per turn is unknown with its reason,
// never 0 and never a split of the turn's (constraint 6).
export const roundUsageSchema = ownTurnUsageSchema.extend({
  // pi's own cost for the request (Usage.cost.total, USD); absent when the source logs none.
  reportedCostUsd: tokenCountSchema.optional(),
});

export type RoundUsage = z.infer<typeof roundUsageSchema>;

// Usage the turn counts that no round shows: model calls that aren't a round
// of the main agent (pi's tool-result, usage and summary entries, a Copilot
// Chat request without a response in the debug log, an Agent Host subagent's
// calls). The rounds plus this make the turn's own figures.
export const usageOutsideRoundsSchema = z
  .object({
    records: z.number().int().positive(),
    reason: z.string().min(1),
    usage: roundUsageSchema,
  })
  .strict();

export type UsageOutsideRounds = z.infer<typeof usageOutsideRoundsSchema>;

const REQUIRED_FIGURES = ["uncachedInput", "cacheWrite", "cacheRead", "tool", "vision", "reasoning", "output", "costAiCredits"] as const;
const OPTIONAL_FIGURES = ["extendedCacheWrite", "reportedCostUsd"] as const;

type RequiredFigure = (typeof REQUIRED_FIGURES)[number];
type OptionalFigure = (typeof OPTIONAL_FIGURES)[number];

const count = z.number().int().nonnegative();

// One figure summed over a turn's rounds, with coverage: null exactly when no
// round knows it, as every other total in the product.
export const roundFigureTotalSchema = z
  .object({
    value: z.number().nonnegative().nullable(),
    knownRounds: count,
    rounds: count,
    estimated: z.literal(true).optional(),
  })
  .strict()
  .refine((total) => total.knownRounds <= total.rounds, { message: "knownRounds cannot exceed rounds", path: ["knownRounds"] })
  .refine((total) => (total.value === null) === (total.knownRounds === 0), { message: "value is null exactly when no round is known", path: ["value"] });

export type RoundFigureTotal = z.infer<typeof roundFigureTotalSchema>;

export const roundUsageTotalsSchema = z
  .object({
    ...Object.fromEntries(REQUIRED_FIGURES.map((figure) => [figure, roundFigureTotalSchema])),
    ...Object.fromEntries(OPTIONAL_FIGURES.map((figure) => [figure, roundFigureTotalSchema.optional()])),
  } as Record<RequiredFigure, typeof roundFigureTotalSchema> & Record<OptionalFigure, z.ZodOptional<typeof roundFigureTotalSchema>>)
  .strict();

export type RoundUsageTotals = z.infer<typeof roundUsageTotalsSchema>;

function figureTotal(counts: readonly (TokenCount | undefined)[]): RoundFigureTotal {
  let value = 0;
  let knownRounds = 0;
  let estimated = false;
  for (const figure of counts) {
    if (!figure?.known) continue;
    value += figure.value;
    knownRounds += 1;
    estimated ||= figure.estimated === true;
  }
  return { value: knownRounds === 0 ? null : value, knownRounds, rounds: counts.length, ...(estimated ? { estimated: true as const } : {}) };
}

// Each figure over the rounds: the known rounds' sum and how many rounds know
// it. A round without usage is unknown for every figure. An optional figure
// is listed only when some round records it.
export function summarizeRoundUsage(usages: readonly (RoundUsage | undefined)[]): RoundUsageTotals {
  const totals: Partial<Record<RequiredFigure | OptionalFigure, RoundFigureTotal>> = {};
  for (const figure of REQUIRED_FIGURES) {
    totals[figure] = figureTotal(usages.map((usage) => usage?.[figure]));
  }
  for (const figure of OPTIONAL_FIGURES) {
    if (usages.some((usage) => usage?.[figure] !== undefined)) {
      totals[figure] = figureTotal(usages.map((usage) => usage?.[figure]));
    }
  }
  return totals as RoundUsageTotals;
}

const OPTIONAL_FIGURE_MISSING_REASON = "Not every part of this usage records this figure.";

// All-or-nothing, like sumTokenCounts, but the first unknown part's reason
// and a local-tokenizer estimate's mark are kept.
function addCounts(counts: readonly TokenCount[]): TokenCount {
  let value = 0;
  let estimated = false;
  for (const figure of counts) {
    if (!figure.known) return figure;
    value += figure.value;
    estimated ||= figure.estimated === true;
  }
  return { known: true, value, ...(estimated ? { estimated: true } : {}) };
}

// Several model calls' usage as one, e.g. the calls outside a turn's rounds.
// The model is the latest part's.
export function addRoundUsages(usages: readonly RoundUsage[]): RoundUsage {
  const last = usages.at(-1);
  if (!last) {
    throw new Error("addRoundUsages needs at least one usage");
  }
  const sum: Record<string, TokenCount | string> = { model: last.model };
  for (const figure of REQUIRED_FIGURES) {
    sum[figure] = addCounts(usages.map((usage) => usage[figure]));
  }
  for (const figure of OPTIONAL_FIGURES) {
    if (usages.every((usage) => usage[figure] === undefined)) continue;
    sum[figure] = addCounts(usages.map((usage) => usage[figure] ?? unavailableTokenCount(OPTIONAL_FIGURE_MISSING_REASON)));
  }
  return sum as RoundUsage;
}

// The usage of a turn that is one request (a mitmproxy exchange) as that
// request's round: the same figures, without the turn-only fields.
export function roundUsageOfRequest(usage: TurnUsage): RoundUsage {
  const round: Record<string, unknown> = { model: usage.model };
  for (const figure of REQUIRED_FIGURES) round[figure] = usage[figure];
  for (const figure of OPTIONAL_FIGURES) {
    if (usage[figure] !== undefined) round[figure] = usage[figure];
  }
  return round as RoundUsage;
}
