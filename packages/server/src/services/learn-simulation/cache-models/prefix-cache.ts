// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { CacheOutcome } from "@agent-cost-analyzer/domain";
import {
  validPrefixTokens,
  type CacheRequest,
  type KnownCacheResult,
} from "../cache-model.js";

export interface PrefixCacheConfig {
  minCacheableTokens: number;
  incrementTokens?: number;
  // Tokens at the end of every request the vendor recomputes at the standard
  // input rate (S17); 0 or absent means none.
  trailingRecomputeTokens?: number;
  ttlMinutes: number;
  writeCharged: boolean;
}

interface Entry {
  tokens: number;
  expiresAt: number;
}

// Implicit prefix caching (S7, S17): the provider matches the longest cached
// prefix on its own, so there are no breakpoints to place. Shared by the
// documented automatic-prefix kind and the assumed best-effort kind.
export class PrefixCache {
  private entry: Entry | undefined;

  constructor(private readonly config: PrefixCacheConfig) {}

  // Order: expiry, minimum, trailing window, then invalidation (S17).
  request(req: CacheRequest): KnownCacheResult {
    const total = req.prompt.totalTokens;
    const cacheable = this.align(total);
    const min = this.config.minCacheableTokens;
    const belowMinimum = min > 0 && cacheable < min;
    const cacheableTokens = belowMinimum ? 0 : cacheable;

    const live =
      this.entry !== undefined && req.atMinute <= this.entry.expiresAt;
    const expired = this.entry !== undefined && !live;
    const previous = live ? this.entry!.tokens : 0;
    const reusable = this.reusable(previous, total);
    const window = this.config.trailingRecomputeTokens ?? 0;
    const limit = Math.min(validPrefixTokens(req), total - window);
    const validPrefix = Number.isFinite(limit) ? this.align(limit) : limit;
    const read = Math.max(0, Math.min(reusable, validPrefix, cacheableTokens));
    const written = cacheableTokens - read;

    // A hit refreshes the lifetime, like a fresh write does.
    this.entry =
      cacheableTokens === 0
        ? undefined
        : {
            tokens: cacheableTokens,
            expiresAt: req.atMinute + this.config.ttlMinutes,
          };

    const charged = this.config.writeCharged;
    return {
      cacheRead: read,
      cacheWrite: charged ? written : 0,
      extendedCacheWrite: 0,
      // Uncharged writes are billed as plain input.
      uncachedInput: total - read - (charged ? written : 0),
      outcome: outcomeOf(read, reusable),
      ...(expired ? { expired: true as const } : {}),
      ...(belowMinimum ? { belowMinimum: min } : {}),
    };
  }

  // The cached prefix a follow-up can still read: the whole previous request
  // when the follow-up adds at least the trailing window, otherwise the
  // previous request without its last window of tokens ("cache lookup snaps
  // back", Google's Gemini 4 caching guide).
  private reusable(previous: number, total: number): number {
    const window = this.config.trailingRecomputeTokens ?? 0;
    if (window === 0 || total - previous >= window) return previous;
    return Math.max(0, previous - window);
  }

  private align(tokens: number): number {
    const step = this.config.incrementTokens;
    return step === undefined ? tokens : Math.floor(tokens / step) * step;
  }
}

function outcomeOf(read: number, reusable: number): CacheOutcome {
  if (read === 0) return "miss";
  return read >= reusable ? "hit" : "partial";
}
