// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Session } from "@agent-cost-analyzer/domain";
import { FileSessionCache, type SessionCacheBudget, type StampReader } from "../data-sources/log-providers/session-cache/file-session-cache.js";
import { STANDALONE_SESSION_CACHE_BUDGET } from "../data-sources/log-providers/session-cache/session-cache-budgets.js";
import type { SessionBuild, SessionCache, SessionFileRef, SessionTier } from "../data-sources/log-providers/session-cache/session-cache.js";

// Task 6.2b test support: a real FileSessionCache that counts the builds a
// provider asks for, per tier and file. Values are deep-frozen, so a caller
// that mutates a cached session throws instead of corrupting the next answer.

/** An hour ahead: files written by a test count as settled (no call can set ctime back). */
export const settledClock = (): number => Date.now() + 3_600_000;

export class CountingSessionCache implements SessionCache {
  readonly builds: { tier: SessionTier; path: string }[] = [];

  constructor(readonly inner: FileSessionCache) {}

  read(tier: SessionTier, file: SessionFileRef, build: () => Promise<SessionBuild>): Promise<readonly Session[] | null> {
    return this.inner.read(tier, file, () => {
      this.builds.push({ tier, path: file.path });
      return build();
    });
  }

  completeListing(listedPaths: readonly string[], idToPath: ReadonlyMap<string, string>): void {
    this.inner.completeListing(listedPaths, idToPath);
  }

  pathOfId(sessionId: string): string | undefined {
    return this.inner.pathOfId(sessionId);
  }

  count(tier: SessionTier, filePath?: string): number {
    return this.builds.filter((entry) => entry.tier === tier && (filePath === undefined || entry.path === filePath)).length;
  }
}

export interface CountingSessionCacheOptions {
  salt: string;
  now?: () => number;
  budget?: SessionCacheBudget;
  stat?: StampReader;
}

export function countingSessionCache(options: CountingSessionCacheOptions): CountingSessionCache {
  return new CountingSessionCache(
    new FileSessionCache({
      salt: options.salt,
      budget: options.budget ?? STANDALONE_SESSION_CACHE_BUDGET,
      now: options.now ?? settledClock,
      freezeValues: true,
      ...(options.stat ? { stat: options.stat } : {}),
    }),
  );
}
