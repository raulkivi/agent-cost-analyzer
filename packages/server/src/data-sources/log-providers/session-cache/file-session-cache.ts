// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { statSync } from "node:fs";
import type { Session } from "@agent-cost-analyzer/domain";
import { DEFAULT_SETTLE_WINDOW_MS, isSettled, MAX_STAMPS, toFileStamp, versionOf, type FileStamp } from "./file-stamp.js";
import {
  LruSessionStore,
  MAX_KEY_LENGTH,
  MAX_VERSION_LENGTH,
  MAX_WEIGHT_LIMIT,
  type LruSessionStoreOptions,
} from "./lru-session-store.js";
import { estimateRetainedBytes } from "./retained-size.js";
import type { SessionBuild, SessionCache, SessionFileRef, SessionTier } from "./session-cache.js";

// Ledger v2 task 6.2b (docs/plans/ledger-v2/session-cache.md §2 to §5): the
// session cache over the file system. A value is served only while the stamps
// (size, mtime, ctime) of its file and declared dependencies match the ones
// taken before it was built, and only if they were settled then.

/** A file's stamp, or null when it does not exist. Throws on any other I/O error. */
export type StampReader = (path: string) => FileStamp | null;

export interface SessionCacheBudget {
  /** The summary tier: one entry per listed file, each of weight 1. */
  readonly summaries: LruSessionStoreOptions;
  /** The detail tier, which also holds cost values: weight is the estimated heap bytes of the built sessions (`weighDetail`). */
  readonly details: LruSessionStoreOptions;
}

export interface FileSessionCacheOptions {
  /** The provider's format number (design §2.3): part of every version. */
  readonly salt: string;
  readonly budget: SessionCacheBudget;
  readonly stat?: StampReader;
  /** Milliseconds since the epoch. The real clock, never the app's fixed one. */
  readonly now?: () => number;
  readonly settleWindowMs?: number;
  /**
   * The weight of a detail entry, in the unit of the budget's `maxWeight`.
   * Defaults to `estimateRetainedBytes`. The result is rounded up into 1 to
   * `MAX_WEIGHT_LIMIT`; NaN or a throw keeps nothing.
   */
  readonly weighDetail?: (sessions: readonly Session[]) => number;
  /** Tests only: deep-freezes every value, so a caller that mutates one throws. */
  readonly freezeValues?: boolean;
}

export interface SessionCacheTierStats {
  readonly entries: number;
  readonly weight: number;
}

export function statFileStamp(path: string): FileStamp | null {
  let stats;
  try {
    stats = statSync(path, { throwIfNoEntry: false });
  } catch (error) {
    // A parent that is a file, not a folder, means the path cannot exist.
    if ((error as NodeJS.ErrnoException | null)?.code === "ENOTDIR") return null;
    throw error;
  }
  return stats === undefined ? null : toFileStamp(stats);
}

function deepFreeze(value: unknown): void {
  if (typeof value !== "object" || value === null || Object.isFrozen(value)) return;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
}

type Prepared =
  | { readonly kind: "absent" }
  | { readonly kind: "uncacheable" }
  | { readonly kind: "versioned"; readonly version: string; readonly settled: boolean };

const UNCACHEABLE: Prepared = { kind: "uncacheable" };
// A version never ends in a word: its last part is a file stamp (file-stamp.ts).
const COST_VERSION_SUFFIX = "|cost";
const isCostVersion = (version: string): boolean => version.endsWith(COST_VERSION_SUFFIX);
const ZERO_STAMP: FileStamp = { size: 0, mtimeMs: 0, ctimeMs: 0 };

export class FileSessionCache implements SessionCache {
  readonly #salt: string;
  readonly #stat: StampReader;
  readonly #now: () => number;
  readonly #settleWindowMs: number;
  readonly #freezeValues: boolean;
  readonly #weighDetail: (sessions: readonly Session[]) => number;
  readonly #summaries: LruSessionStore<SessionBuild>;
  readonly #details: LruSessionStore<SessionBuild>;
  #idIndex: ReadonlyMap<string, string> = new Map();

  constructor(options: FileSessionCacheOptions) {
    // Each check throws the pure module's RangeError, so a bad option fails
    // at composition, not on the first read.
    versionOf(options.salt, [ZERO_STAMP]);
    const settleWindowMs = options.settleWindowMs ?? DEFAULT_SETTLE_WINDOW_MS;
    isSettled(ZERO_STAMP, 0, settleWindowMs);
    this.#summaries = new LruSessionStore(options.budget.summaries);
    this.#details = new LruSessionStore(options.budget.details);
    this.#salt = options.salt;
    this.#stat = options.stat ?? statFileStamp;
    this.#now = options.now ?? Date.now;
    this.#settleWindowMs = settleWindowMs;
    this.#freezeValues = options.freezeValues ?? false;
    this.#weighDetail = options.weighDetail ?? estimateRetainedBytes;
  }

  async read(tier: SessionTier, file: SessionFileRef, build: () => Promise<SessionBuild>): Promise<readonly Session[] | null> {
    const prepared = this.#prepare(file);
    if (prepared.kind === "absent") {
      this.#forget(file.path);
      return null;
    }
    if (prepared.kind === "uncacheable") return (await this.#build(build)).sessions;

    const store = tier === "summary" ? this.#summaries : this.#details;
    // Session cache §13: a file's cost and detail values share one slot of the
    // detail tier. A cost read takes the detail value held or being built for
    // the same version; a detail read never takes a cost value (another version).
    const held = tier === "cost" ? store.find(file.path, prepared.version) : undefined;
    if (held !== undefined) return (await held).sessions;
    const version = tier === "cost" ? `${prepared.version}${COST_VERSION_SUFFIX}` : prepared.version;
    if (version.length > MAX_VERSION_LENGTH) return (await this.#build(build)).sessions;
    const loader = tier === "summary" ? () => this.#buildSummary(file.path, prepared, build) : () => this.#build(build);
    const result = await store.load(
      file.path,
      version,
      loader,
      // An invalid weight is the store's documented "do not keep" (spec §9.6),
      // decided inside the store's own continuation so no other caller can
      // see the value in between.
      (value) => (value.keepable ? this.#weightOf(tier, value) : 0),
      prepared.settled,
    );
    return result.sessions;
  }

  completeListing(listedPaths: readonly string[], idToPath: ReadonlyMap<string, string>): void {
    const listed = new Set(listedPaths);
    for (const store of [this.#summaries, this.#details]) {
      for (const key of store.keys()) if (!listed.has(key)) store.delete(key);
    }
    this.#idIndex = new Map(idToPath);
  }

  pathOfId(sessionId: string): string | undefined {
    return this.#idIndex.get(sessionId);
  }

  // Detail and cost values share the detail tier's budget; each is counted apart.
  stats(): { summaries: SessionCacheTierStats; details: SessionCacheTierStats; costs: SessionCacheTierStats } {
    return {
      summaries: { entries: this.#summaries.size, weight: this.#summaries.totalWeight },
      details: this.#details.tally((version) => !isCostVersion(version)),
      costs: this.#details.tally(isCostVersion),
    };
  }

  // The clock is read before the stats, so a file written between the two
  // looks newer than the clock and counts as not settled.
  #prepare(file: SessionFileRef): Prepared {
    if (file.path.length === 0 || file.path.length > MAX_KEY_LENGTH) return UNCACHEABLE;
    const nowMs = this.#now();
    try {
      const main = this.#stat(file.path);
      if (main === null) return { kind: "absent" };
      const dependencies = file.dependencies === undefined ? [] : [...file.dependencies()].sort();
      if (dependencies.length + 1 > MAX_STAMPS) return UNCACHEABLE;
      const stamps: (FileStamp | null)[] = [main];
      for (const dependency of dependencies) stamps.push(this.#stat(dependency));
      const salt = file.variant === undefined ? this.#salt : `${this.#salt}:${file.variant}`;
      const version = versionOf(salt, stamps);
      if (version.length > MAX_VERSION_LENGTH) return UNCACHEABLE;
      let settled = true;
      for (const stamp of stamps) {
        if (stamp === null) continue;
        settled &&= isSettled(stamp, nowMs, this.#settleWindowMs);
      }
      return { kind: "versioned", version, settled };
    } catch {
      // A file that cannot be stated, or a variant no version can hold, is
      // built as without a cache: the build reports any error, and nothing
      // is kept.
      return UNCACHEABLE;
    }
  }

  // A summary weighs 1, so its tier counts entries. A detail weighs what the
  // built sessions hold, never their source bytes: a shared dependency such as
  // VS Code's agent-traces.db would count once per session (session-cache.md §4).
  #weightOf(tier: SessionTier, value: SessionBuild): number {
    if (tier === "summary") return 1;
    const weight = this.#weighDetail(value.sessions);
    return Number.isNaN(weight) ? weight : Math.min(Math.max(Math.ceil(weight), 1), MAX_WEIGHT_LIMIT);
  }

  // A summary build's cost sessions go to the cost tier when the summary may be
  // kept, unless the file's detail value for the same stamps is held or being
  // built: it serves cost reads too. The summary tier keeps the summaries only.
  async #buildSummary(path: string, prepared: { version: string; settled: boolean }, build: () => Promise<SessionBuild>): Promise<SessionBuild> {
    const value = await this.#build(build);
    if (value.cost === undefined) return value;
    const version = `${prepared.version}${COST_VERSION_SUFFIX}`;
    if (value.keepable && prepared.settled && version.length <= MAX_VERSION_LENGTH && this.#details.find(path, prepared.version) === undefined) {
      const cost: SessionBuild = { sessions: value.cost, keepable: true };
      const weight = this.#weightOf("cost", cost);
      if (!Number.isNaN(weight)) this.#details.set(path, version, cost, weight);
    }
    return { sessions: value.sessions, keepable: value.keepable };
  }

  async #build(build: () => Promise<SessionBuild>): Promise<SessionBuild> {
    const value = await build();
    if (this.#freezeValues) deepFreeze(value);
    return value;
  }

  #forget(path: string): void {
    if (path.length === 0 || path.length > MAX_KEY_LENGTH) return;
    this.#summaries.delete(path);
    this.#details.delete(path);
  }
}
