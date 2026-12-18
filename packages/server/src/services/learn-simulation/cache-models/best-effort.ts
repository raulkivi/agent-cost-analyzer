// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { CachingKind } from "@agent-cost-analyzer/domain";
import type {
  CacheModel,
  CacheRequest,
  KnownCacheResult,
} from "../cache-model.js";
import { PrefixCache } from "./prefix-cache.js";

type BestEffortKind = Extract<CachingKind, { kind: "best-effort" }>;

// The vendor documents no lifetime, so the caller supplies an assumed one
// (listed in the assumptions popover) instead of this model inventing it. A
// documented minimum and trailing window apply; absent ones don't (S17).
export class BestEffortCacheModel implements CacheModel {
  private readonly cache: PrefixCache;

  constructor(kind: BestEffortKind, options: { assumedTtlMinutes: number }) {
    this.cache = new PrefixCache({
      minCacheableTokens: kind.minCacheableTokens ?? 0,
      trailingRecomputeTokens: kind.trailingRecomputeTokens,
      ttlMinutes: options.assumedTtlMinutes,
      writeCharged: false,
    });
  }

  request(req: CacheRequest): KnownCacheResult {
    return this.cache.request(req);
  }
}
