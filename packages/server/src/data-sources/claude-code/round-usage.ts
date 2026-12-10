// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { sumTokenCounts, unavailableTokenCount, type TokenCount } from "@agent-cost-analyzer/domain";
import type { ClaudeCodeRawEntry } from "./claude-code-jsonl-reader.js";
import type { ClaudeCodeRound } from "./round-grouper.js";

const MISSING_FIELD_REASON =
  "Claude Code's assistant message did not include a numeric usage figure for this round.";

function messageOf(entry: ClaudeCodeRawEntry): Record<string, unknown> | null {
  return typeof entry.message === "object" && entry.message !== null
    ? (entry.message as Record<string, unknown>)
    : null;
}

// The full `usage` object is repeated identically across every content-block
// entry that shares one message.id (confirmed against a real captured
// session — it describes the whole response, not the individual block), so
// exactly one entry's usage represents the round; summing per-entry would
// multiply-count a response split across several blocks.
function usageOf(round: ClaudeCodeRound): Record<string, unknown> | undefined {
  for (const entry of round.entries) {
    const usage = messageOf(entry)?.usage;
    if (typeof usage === "object" && usage !== null) {
      return usage as Record<string, unknown>;
    }
  }
  return undefined;
}

export function modelOf(round: ClaudeCodeRound): string | undefined {
  for (const entry of round.entries) {
    const model = messageOf(entry)?.model;
    if (typeof model === "string") {
      return model;
    }
  }
  return undefined;
}

function numericField(value: unknown): TokenCount {
  return typeof value === "number" ? { known: true, value } : unavailableTokenCount(MISSING_FIELD_REASON);
}

function thinkingTokensOf(usage: Record<string, unknown> | undefined): TokenCount {
  const details = usage?.output_tokens_details;
  const value = typeof details === "object" && details !== null ? (details as Record<string, unknown>).thinking_tokens : undefined;
  return numericField(value);
}

const NO_EXTENDED_SPLIT_REASON =
  "Claude Code's usage object for a round that wrote cache did not split its cache writes by lifetime (cache_creation.ephemeral_1h_input_tokens), so how many were 1-hour writes is unknown.";

// Phase 15 step 15.6: the 1-hour subset of each round's cache writes
// (`usage.cache_creation.ephemeral_1h_input_tokens`, seen in real captures
// beside `ephemeral_5m_input_tokens`), which the 1-hour price applies to. A
// round that wrote nothing has none even without the breakdown.
function extendedCacheWriteOf(round: ClaudeCodeRound): TokenCount {
  const usage = usageOf(round);
  const breakdown = usage?.cache_creation;
  if (typeof breakdown === "object" && breakdown !== null) {
    const value = (breakdown as Record<string, unknown>).ephemeral_1h_input_tokens;
    if (typeof value === "number") return { known: true, value };
  }
  return usage?.cache_creation_input_tokens === 0 ? { known: true, value: 0 } : unavailableTokenCount(NO_EXTENDED_SPLIT_REASON);
}

export interface RoundUsageSums {
  uncachedInput: TokenCount;
  cacheWrite: TokenCount;
  cacheRead: TokenCount;
  reasoning: TokenCount;
  output: TokenCount;
  extendedCacheWrite: TokenCount;
}

// One round's own figures, read once from the usage its entries repeat.
// Ledger v2 task 6.3: the turn inspector shows them per round.
export function usageOfRound(round: ClaudeCodeRound): RoundUsageSums {
  const usage = usageOf(round);
  return {
    uncachedInput: numericField(usage?.input_tokens),
    cacheWrite: numericField(usage?.cache_creation_input_tokens),
    cacheRead: numericField(usage?.cache_read_input_tokens),
    reasoning: thinkingTokensOf(usage),
    output: numericField(usage?.output_tokens),
    extendedCacheWrite: extendedCacheWriteOf(round),
  };
}

// One summation for a turn's rounds and a subagent run's rounds, so both
// count a round once (grouped by message.id) and split cache writes alike.
// It adds up usageOfRound, so a turn's rounds sum to the turn.
export function sumRoundUsage(rounds: ClaudeCodeRound[]): RoundUsageSums {
  const each = rounds.map(usageOfRound);
  const sum = (figure: keyof RoundUsageSums, reason: string): TokenCount =>
    sumTokenCounts(
      each.map((usage) => usage[figure]),
      reason,
    );
  return {
    uncachedInput: sum("uncachedInput", MISSING_FIELD_REASON),
    cacheWrite: sum("cacheWrite", MISSING_FIELD_REASON),
    cacheRead: sum("cacheRead", MISSING_FIELD_REASON),
    reasoning: sum("reasoning", MISSING_FIELD_REASON),
    output: sum("output", MISSING_FIELD_REASON),
    extendedCacheWrite: sum("extendedCacheWrite", NO_EXTENDED_SPLIT_REASON),
  };
}
