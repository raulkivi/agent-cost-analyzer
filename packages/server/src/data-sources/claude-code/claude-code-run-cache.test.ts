// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import {
  ClaudeCodeRunTranscriptCache,
  DEFAULT_RUN_CACHE_ENTRIES,
  DEFAULT_RUN_CACHE_FILES,
  type RunFileStamp,
} from "./claude-code-run-cache.js";
import type { ClaudeCodeRawEntry } from "./claude-code-jsonl-reader.js";

const entries = (count: number): ClaudeCodeRawEntry[] => Array.from({ length: count }, () => ({ type: "assistant" }));

function setup(options: { maxFiles?: number; maxEntries?: number } = {}) {
  const stamps = new Map<string, RunFileStamp | null>();
  const reads: string[] = [];
  const sizes = new Map<string, number>();
  const cache = new ClaudeCodeRunTranscriptCache({
    stat: async (file) => stamps.get(file) ?? null,
    read: async (file) => {
      reads.push(file);
      if (sizes.get(file) === -1) throw new Error("boom");
      return entries(sizes.get(file) ?? 1);
    },
    ...options,
  });
  return { cache, stamps, reads, sizes };
}

describe("ClaudeCodeRunTranscriptCache", () => {
  it("reads an unchanged transcript once", async () => {
    const { cache, stamps, reads } = setup();
    stamps.set("/a", { size: 10, mtimeMs: 1, ctimeMs: 1 });

    await cache.load("/a");
    const second = await cache.load("/a");

    expect(reads).toEqual(["/a"]);
    expect(second.status).toBe("read");
  });

  it("reads again when the size or the mtime changes", async () => {
    const { cache, stamps, reads } = setup();
    stamps.set("/a", { size: 10, mtimeMs: 1, ctimeMs: 1 });
    await cache.load("/a");
    stamps.set("/a", { size: 11, mtimeMs: 1, ctimeMs: 1 });
    await cache.load("/a");
    stamps.set("/a", { size: 11, mtimeMs: 2, ctimeMs: 1 });
    await cache.load("/a");

    expect(reads).toHaveLength(3);
  });

  // Task 6.2b: the session cache keys a session on its subagent files' ctime
  // too, so the run summaries under it must not be staler than that.
  it("reads again when only the ctime changes (a same-size rewrite with the mtime restored)", async () => {
    const { cache, stamps, reads } = setup();
    stamps.set("/a", { size: 10, mtimeMs: 1, ctimeMs: 1 });
    await cache.load("/a");
    stamps.set("/a", { size: 10, mtimeMs: 1, ctimeMs: 2 });
    await cache.load("/a");

    expect(reads).toHaveLength(2);
  });

  it("shares one read between concurrent loads", async () => {
    const { cache, stamps, reads } = setup();
    stamps.set("/a", { size: 10, mtimeMs: 1, ctimeMs: 1 });

    await Promise.all([cache.load("/a"), cache.load("/a")]);

    expect(reads).toHaveLength(1);
  });

  it("reports a vanished file as missing and an unreadable one as unreadable, keeping neither", async () => {
    const { cache, stamps, reads, sizes } = setup();

    expect(await cache.load("/gone")).toEqual({ status: "missing" });

    stamps.set("/bad", { size: 1, mtimeMs: 1, ctimeMs: 1 });
    sizes.set("/bad", -1);
    expect(await cache.load("/bad")).toEqual({ status: "unreadable" });
    await cache.load("/bad");
    expect(reads.filter((file) => file === "/bad")).toHaveLength(2);
  });

  it("evicts the least recently used file past the file bound", async () => {
    const { cache, stamps, reads } = setup({ maxFiles: 2 });
    for (const file of ["/a", "/b", "/c"]) stamps.set(file, { size: 1, mtimeMs: 1, ctimeMs: 1 });

    await cache.load("/a");
    await cache.load("/b");
    await cache.load("/a"); // a is now the most recent
    await cache.load("/c"); // evicts b
    await cache.load("/a");
    await cache.load("/b");

    expect(reads).toEqual(["/a", "/b", "/c", "/b"]);
  });

  it("bounds the kept lines and does not keep one transcript above the bound", async () => {
    const { cache, stamps, reads, sizes } = setup({ maxEntries: 10 });
    for (const file of ["/a", "/b", "/big"]) stamps.set(file, { size: 1, mtimeMs: 1, ctimeMs: 1 });
    sizes.set("/a", 6);
    sizes.set("/b", 6);
    sizes.set("/big", 11);

    await cache.load("/a");
    await cache.load("/b"); // 12 lines: evicts a
    await cache.load("/big");
    await cache.load("/big");
    await cache.load("/a");

    expect(reads).toEqual(["/a", "/b", "/big", "/big", "/a"]);
  });

  // Fix B1: one listing of the largest real corpus measured read 2,352 run
  // files and kept 252,039 lines; the old bounds (1,024 files, 200,000 lines)
  // made each listing evict its own entries.
  it("holds one listing of 2,352 files and 252,039 lines with its default bounds", async () => {
    const { cache, stamps, reads, sizes } = setup();
    const files = Array.from({ length: 2_352 }, (_, index) => `/run-${index}`);
    for (const [index, file] of files.entries()) {
      stamps.set(file, { size: 1, mtimeMs: 1, ctimeMs: 1 });
      sizes.set(file, index < 39 ? 108 : 107); // 252,039 lines in all
    }

    for (const pass of [1, 2]) {
      cache.startListing();
      for (const file of files) await cache.load(file);
      expect(reads, `pass ${pass}`).toHaveLength(files.length);
    }
    expect(DEFAULT_RUN_CACHE_FILES).toBeGreaterThanOrEqual(2 * 2_352);
    expect(DEFAULT_RUN_CACHE_ENTRIES).toBeGreaterThanOrEqual(1.5 * 252_039);
  });

  it("never evicts an entry the current listing used: past the bound it keeps what it has and drops the newcomer", async () => {
    const { cache, stamps, reads } = setup({ maxFiles: 3 });
    const files = ["/a", "/b", "/c", "/d", "/e"];
    for (const file of files) stamps.set(file, { size: 1, mtimeMs: 1, ctimeMs: 1 });

    cache.startListing();
    for (const file of files) await cache.load(file);
    reads.length = 0;
    cache.startListing();
    for (const file of files) await cache.load(file);

    // Plain LRU would read all five again.
    expect(reads).toEqual(["/d", "/e"]);
  });

  it("bounds the kept lines the same way within one listing", async () => {
    const { cache, stamps, reads, sizes } = setup({ maxEntries: 10 });
    for (const file of ["/a", "/b", "/c"]) {
      stamps.set(file, { size: 1, mtimeMs: 1, ctimeMs: 1 });
      sizes.set(file, 4);
    }

    cache.startListing();
    for (const file of ["/a", "/b", "/c"]) await cache.load(file); // c would make 12 lines: not kept
    for (const file of ["/a", "/b", "/c"]) await cache.load(file);

    expect(reads).toEqual(["/a", "/b", "/c", "/c"]);
  });

  it("evicts entries of an earlier listing first, least recently used first", async () => {
    const { cache, stamps, reads } = setup({ maxFiles: 2 });
    for (const file of ["/a", "/b", "/c"]) stamps.set(file, { size: 1, mtimeMs: 1, ctimeMs: 1 });

    cache.startListing();
    await cache.load("/a");
    await cache.load("/b");
    cache.startListing();
    await cache.load("/b"); // b now belongs to this listing
    await cache.load("/c"); // evicts a, the earlier listing's entry
    await cache.load("/b");
    await cache.load("/c");
    await cache.load("/a");

    expect(reads).toEqual(["/a", "/b", "/c", "/a"]);
  });

  it("still reads a changed file again inside a listing", async () => {
    const { cache, stamps, reads } = setup({ maxFiles: 1 });
    stamps.set("/a", { size: 1, mtimeMs: 1, ctimeMs: 1 });

    cache.startListing();
    await cache.load("/a");
    stamps.set("/a", { size: 2, mtimeMs: 2, ctimeMs: 2 });
    await cache.load("/a");
    await cache.load("/a");

    expect(reads).toEqual(["/a", "/a"]);
  });
});
