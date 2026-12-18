// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { stat } from "node:fs/promises";
import type { ClaudeCodeRawEntry } from "./claude-code-jsonl-reader.js";
import type { ClaudeCodeRunTranscript } from "./subagent-attribution.js";
import { readSubagentTranscript } from "./subagent-transcript-reader.js";

// Run summaries for the Sessions list (plan D16): the slim lines of each
// subagent transcript, kept while the file's size, mtime and ctime are unchanged. The
// list reads every session, and a project can hold gigabytes of transcripts;
// without this each refresh would parse them all again. The lines hold numbers
// and ids only (subagent-transcript-reader.ts), and both the files and the
// lines kept are bounded. Callers treat the entries as read-only.
//
// A listing reads every run file, which is LRU's worst case: with fewer slots
// than files it evicts its own entries before the detail reads that follow
// need them. So the bounds hold one listing of the largest corpus measured
// (2,352 files, 252,039 lines; about 830 bytes of heap a line) with
// headroom, and an entry the current listing used is never evicted for
// another: past the bound the newcomer is returned and not kept. Entries of
// earlier listings go first, least recently used first. Before the first
// listing the cache is a plain LRU.

export interface RunFileStamp {
  size: number;
  mtimeMs: number;
  // A same-size rewrite with the mtime restored changes only the ctime; the
  // session cache above keys on it too (session-cache.md §3).
  ctimeMs: number;
}

export interface ClaudeCodeRunCacheOptions {
  /** Null when the file doesn't exist; rejects on any other I/O error. */
  stat?: (filePath: string) => Promise<RunFileStamp | null>;
  read?: (filePath: string) => Promise<ClaudeCodeRawEntry[]>;
  maxFiles?: number;
  /** Total slim lines kept across files (about 830 bytes of heap each on real logs). */
  maxEntries?: number;
}

export const DEFAULT_RUN_CACHE_FILES = 10_000;
/** About 330 MiB at the measured 830 bytes a line. */
export const DEFAULT_RUN_CACHE_ENTRIES = 400_000;

async function statRunFile(filePath: string): Promise<RunFileStamp | null> {
  try {
    const stats = await stat(filePath);
    return { size: stats.size, mtimeMs: stats.mtimeMs, ctimeMs: stats.ctimeMs };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | null)?.code;
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    throw error;
  }
}

interface Entry {
  stamp: RunFileStamp;
  // Shared by concurrent loads, so one parse serves them all.
  load: Promise<ClaudeCodeRunTranscript>;
  entryCount: number;
  /** The listing that last used it; 0 before the first listing. */
  listing: number;
}

export class ClaudeCodeRunTranscriptCache {
  // Map order is recency: a hit moves to the end, the first key is evicted.
  private readonly entries = new Map<string, Entry>();
  private readonly statFile: NonNullable<ClaudeCodeRunCacheOptions["stat"]>;
  private readonly readFile: NonNullable<ClaudeCodeRunCacheOptions["read"]>;
  private readonly maxFiles: number;
  private readonly maxEntries: number;
  private keptEntries = 0;
  private listing = 0;

  constructor(options: ClaudeCodeRunCacheOptions = {}) {
    this.statFile = options.stat ?? statRunFile;
    this.readFile = options.read ?? readSubagentTranscript;
    this.maxFiles = Math.max(1, options.maxFiles ?? DEFAULT_RUN_CACHE_FILES);
    this.maxEntries = Math.max(1, options.maxEntries ?? DEFAULT_RUN_CACHE_ENTRIES);
  }

  /**
   * A full listing starts: from now on, until the next one, an entry used is
   * not evicted for another (see the header).
   */
  startListing(): void {
    this.listing += 1;
  }

  async load(filePath: string): Promise<ClaudeCodeRunTranscript> {
    let stamp: RunFileStamp | null;
    try {
      stamp = await this.statFile(filePath);
    } catch {
      this.drop(filePath);
      return { status: "unreadable" };
    }
    if (stamp === null) {
      this.drop(filePath);
      return { status: "missing" };
    }

    const cached = this.entries.get(filePath);
    if (
      cached !== undefined &&
      cached.stamp.size === stamp.size &&
      cached.stamp.mtimeMs === stamp.mtimeMs &&
      cached.stamp.ctimeMs === stamp.ctimeMs
    ) {
      this.entries.delete(filePath);
      this.entries.set(filePath, cached);
      cached.listing = this.listing;
      return cached.load;
    }

    // The stamp is taken before the read, so a file appended to meanwhile reads
    // as changed next time: a stale entry is read again, never kept.
    this.drop(filePath);
    const load = this.parse(filePath);
    const entry: Entry = { stamp, load, entryCount: 0, listing: this.listing };
    this.entries.set(filePath, entry);
    const result = await load;
    if (this.entries.get(filePath) !== entry) return result;

    if (result.status !== "read" || result.entries.length > this.maxEntries) {
      this.entries.delete(filePath); // a failure is retried; one huge transcript is not worth holding
    } else {
      entry.entryCount = result.entries.length;
      this.keptEntries += entry.entryCount;
      this.evictOverflow(filePath);
    }
    return result;
  }

  private async parse(filePath: string): Promise<ClaudeCodeRunTranscript> {
    try {
      return { status: "read", entries: await this.readFile(filePath) };
    } catch {
      return { status: "unreadable" };
    }
  }

  private drop(filePath: string): void {
    const entry = this.entries.get(filePath);
    if (entry === undefined) return;
    this.keptEntries -= entry.entryCount;
    this.entries.delete(filePath);
  }

  // Map order is recency and listings only grow, so once the oldest entry
  // belongs to the current listing every entry does: the newcomer gives way.
  private evictOverflow(newcomer: string): void {
    while (this.entries.size > this.maxFiles || this.keptEntries > this.maxEntries) {
      const oldest = this.entries.keys().next().value as string | undefined;
      if (oldest === undefined) return;
      const usedByThisListing = this.listing > 0 && this.entries.get(oldest)?.listing === this.listing;
      if (oldest === newcomer || usedByThisListing) {
        this.drop(newcomer);
        return;
      }
      this.drop(oldest);
    }
  }
}
