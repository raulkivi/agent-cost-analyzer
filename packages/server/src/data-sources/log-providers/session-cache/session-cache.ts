// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Session } from "@agent-cost-analyzer/domain";

// Ledger v2 task 6.2b (docs/plans/ledger-v2/session-cache.md §2): the port a
// file-backed log provider reads its parsed sessions through. Providers depend
// on this interface only; the composition roots pick the implementation, so
// routers and services never know a cache exists.

/**
 * The summary tier serves the Sessions list; the detail tier serves
 * `readSession`. A cost read (session-cache.md §13) holds only what cost
 * answers need: a detail value may serve it, never the other way round.
 */
export type SessionTier = "summary" | "cost" | "detail";

export interface SessionFileRef {
  /** The session file. It is the cache key. */
  readonly path: string;
  /**
   * Other files and folders the build reads. Their stamps are part of the
   * version, so a change to any of them makes the next read build again.
   * Called only by a cache that needs a version.
   */
  readonly dependencies?: () => readonly string[];
  /**
   * What else the build depends on that is not a file, such as a provider
   * option or a digest of database rows. It joins the salt in the version,
   * so a value built for another variant is never served. At most 256
   * characters with the salt, and no `|`; otherwise nothing is kept.
   */
  readonly variant?: string;
}

export interface SessionBuild {
  readonly sessions: readonly Session[];
  /** False when the build read files outside its declared dependencies: it is returned, never kept. */
  readonly keepable: boolean;
  /**
   * A summary build only (session-cache.md §13): the cost sessions it made on
   * the way, from the same parse. A cache keeps them in the cost tier, under
   * the same stamps, as if a cost read had built them; the summary tier never
   * holds them.
   */
  readonly cost?: readonly Session[];
}

export interface SessionCache {
  /**
   * The sessions built from one file, from the tier while the file and its
   * dependencies are unchanged, else from `build`. Null when the file no
   * longer exists. A rejected build is never kept.
   */
  read(tier: SessionTier, file: SessionFileRef, build: () => Promise<SessionBuild>): Promise<readonly Session[] | null>;
  /**
   * After a full listing of the provider's files: drops every entry whose
   * path was not listed and replaces the id index with `idToPath`.
   */
  completeListing(listedPaths: readonly string[], idToPath: ReadonlyMap<string, string>): void;
  /** The file the last full listing found this session id in, or undefined. */
  pathOfId(sessionId: string): string | undefined;
}

/**
 * Cache off: every read builds, nothing is kept and the id index is always
 * empty, which is how providers read before task 6.2b.
 */
export class NoSessionCache implements SessionCache {
  async read(_tier: SessionTier, _file: SessionFileRef, build: () => Promise<SessionBuild>): Promise<readonly Session[]> {
    return (await build()).sessions;
  }

  completeListing(): void {}

  pathOfId(): undefined {
    return undefined;
  }
}
