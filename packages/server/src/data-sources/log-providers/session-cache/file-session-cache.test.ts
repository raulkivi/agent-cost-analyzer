// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import type { FileStamp } from "./file-stamp.js";
import { FileSessionCache, type FileSessionCacheOptions } from "./file-session-cache.js";
import { MAX_WEIGHT_LIMIT } from "./lru-session-store.js";
import { estimateRetainedBytes } from "./retained-size.js";
import { NoSessionCache, type SessionBuild, type SessionCache, type SessionFileRef } from "./session-cache.js";

// Task 6.2b, design §8 "Unit": a fake file system (a map of stamps) and a
// fake clock, so every freshness rule is checked without a disk or a timer.

const NOW = 1_800_000_000_000;
const OLD = NOW - 60_000;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const stampOf = (size: number, mtimeMs = OLD, ctimeMs = mtimeMs): FileStamp => ({ size, mtimeMs, ctimeMs });

class FakeFiles {
  readonly stamps = new Map<string, FileStamp | Error>();
  readonly statCalls: string[] = [];

  set(path: string, stamp: FileStamp | Error): this {
    this.stamps.set(path, stamp);
    return this;
  }

  remove(path: string): void {
    this.stamps.delete(path);
  }

  readonly stat = (path: string): FileStamp | null => {
    this.statCalls.push(path);
    const stamp = this.stamps.get(path);
    if (stamp instanceof Error) throw stamp;
    return stamp ?? null;
  };
}

const sessionOf = (id: string): Session => ({ id, nested: { turns: [{ index: 0 }] } }) as unknown as Session;

class CountingBuild {
  calls = 0;
  constructor(private readonly id = "s1", private readonly keepable = true) {}

  readonly build = async (): Promise<SessionBuild> => {
    this.calls += 1;
    return { sessions: [sessionOf(`${this.id}#${this.calls}`)], keepable: this.keepable };
  };
}

const BUDGET = {
  summaries: { maxEntries: 100, maxWeight: 100 },
  details: { maxEntries: 100, maxWeight: 1_000_000 },
};

function cacheOver(files: FakeFiles, options: Partial<FileSessionCacheOptions> = {}): FileSessionCache {
  return new FileSessionCache({ salt: "t1", budget: BUDGET, stat: files.stat, now: () => NOW, ...options });
}

const fileRef = (path: string, dependencies?: string[]): SessionFileRef =>
  dependencies === undefined ? { path } : { path, dependencies: () => dependencies };

const idsOf = (sessions: readonly Session[] | null): string[] | null => sessions?.map((session) => session.id) ?? null;

describe("FileSessionCache freshness", () => {
  it("serves a second read of an unchanged file from the tier", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const counter = new CountingBuild();

    const first = await cache.read("summary", fileRef("/a.jsonl"), counter.build);
    const second = await cache.read("summary", fileRef("/a.jsonl"), counter.build);

    expect(counter.calls).toBe(1);
    expect(second).toBe(first);
  });

  it.each([
    ["size", stampOf(11)],
    ["mtime", stampOf(10, OLD + 1, OLD)],
    ["ctime", stampOf(10, OLD, OLD + 0.5)],
  ])("builds again when the file's %s changes", async (_label, changed) => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const counter = new CountingBuild();

    await cache.read("detail", fileRef("/a.jsonl"), counter.build);
    files.set("/a.jsonl", changed);
    const after = await cache.read("detail", fileRef("/a.jsonl"), counter.build);

    expect(counter.calls).toBe(2);
    expect(idsOf(after)).toEqual(["s1#2"]);
  });

  it("builds again when a dependency is added, changed or removed", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10)).set("/a/subagents", stampOf(4096));
    const cache = cacheOver(files);
    const counter = new CountingBuild();
    let dependencies = ["/a/subagents"];
    const ref: SessionFileRef = { path: "/a.jsonl", dependencies: () => dependencies };

    await cache.read("detail", ref, counter.build);
    await cache.read("detail", ref, counter.build);
    expect(counter.calls).toBe(1);

    files.set("/a/subagents/agent-x.jsonl", stampOf(5));
    dependencies = ["/a/subagents", "/a/subagents/agent-x.jsonl"];
    await cache.read("detail", ref, counter.build);
    expect(counter.calls).toBe(2);

    files.set("/a/subagents/agent-x.jsonl", stampOf(6));
    await cache.read("detail", ref, counter.build);
    expect(counter.calls).toBe(3);

    files.remove("/a/subagents/agent-x.jsonl");
    await cache.read("detail", ref, counter.build);
    expect(counter.calls).toBe(4);

    dependencies = ["/a/subagents"];
    await cache.read("detail", ref, counter.build);
    await cache.read("detail", ref, counter.build);
    expect(counter.calls).toBe(5);
  });

  it("builds again when a declared dependency that was absent appears", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const counter = new CountingBuild();
    const ref = fileRef("/a.jsonl", ["/a/subagents"]);

    await cache.read("summary", ref, counter.build);
    await cache.read("summary", ref, counter.build);
    files.set("/a/subagents", stampOf(4096));
    await cache.read("summary", ref, counter.build);

    expect(counter.calls).toBe(2);
  });

  it("versions dependencies in sorted path order, so their order does not matter", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10)).set("/d/1", stampOf(1)).set("/d/2", stampOf(2));
    const cache = cacheOver(files);
    const counter = new CountingBuild();

    await cache.read("detail", fileRef("/a.jsonl", ["/d/2", "/d/1"]), counter.build);
    await cache.read("detail", fileRef("/a.jsonl", ["/d/1", "/d/2"]), counter.build);

    expect(counter.calls).toBe(1);
  });

  it("stats the file before it builds, so a write during the build reads as a change next time", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    let calls = 0;
    const build = async (): Promise<SessionBuild> => {
      calls += 1;
      files.set("/a.jsonl", stampOf(20));
      return { sessions: [sessionOf(`s${calls}`)], keepable: true };
    };

    await cache.read("summary", fileRef("/a.jsonl"), build);
    const second = await cache.read("summary", fileRef("/a.jsonl"), build);

    expect(calls).toBe(2);
    expect(idsOf(second)).toEqual(["s2"]);
  });

  it("returns null for a file that is gone and drops its entries from both tiers", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const counter = new CountingBuild();
    await cache.read("summary", fileRef("/a.jsonl"), counter.build);
    await cache.read("detail", fileRef("/a.jsonl"), counter.build);
    expect(cache.stats().summaries.entries).toBe(1);
    expect(cache.stats().details.entries).toBe(1);

    files.remove("/a.jsonl");
    const gone = await cache.read("detail", fileRef("/a.jsonl"), counter.build);

    expect(gone).toBeNull();
    expect(counter.calls).toBe(2);
    expect(cache.stats().summaries.entries).toBe(0);
    expect(cache.stats().details.entries).toBe(0);
  });

  it("returns a file changed within the settle window but does not keep it", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10, NOW - 2_999));
    const cache = cacheOver(files);
    const counter = new CountingBuild();

    const first = await cache.read("summary", fileRef("/a.jsonl"), counter.build);
    await cache.read("summary", fileRef("/a.jsonl"), counter.build);

    expect(idsOf(first)).toEqual(["s1#1"]);
    expect(counter.calls).toBe(2);
    expect(cache.stats().summaries.entries).toBe(0);
  });

  it("keeps a file once its newest time is the settle window old", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10, NOW - 10_000, NOW - 3_000));
    const cache = cacheOver(files);
    const counter = new CountingBuild();

    await cache.read("summary", fileRef("/a.jsonl"), counter.build);
    await cache.read("summary", fileRef("/a.jsonl"), counter.build);

    expect(counter.calls).toBe(1);
  });

  it("does not keep a value whose dependency changed within the settle window", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10)).set("/a/subagents", stampOf(4096, NOW - 100));
    const cache = cacheOver(files);
    const counter = new CountingBuild();

    await cache.read("detail", fileRef("/a.jsonl", ["/a/subagents"]), counter.build);
    await cache.read("detail", fileRef("/a.jsonl", ["/a/subagents"]), counter.build);

    expect(counter.calls).toBe(2);
  });

  it("never treats a file time ahead of the clock as settled", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10, NOW + 60_000));
    const cache = cacheOver(files);
    const counter = new CountingBuild();

    await cache.read("summary", fileRef("/a.jsonl"), counter.build);
    await cache.read("summary", fileRef("/a.jsonl"), counter.build);

    expect(counter.calls).toBe(2);
  });

  it("uses the settle window it is given", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10, NOW - 5_000));
    const cache = cacheOver(files, { settleWindowMs: 10_000 });
    const counter = new CountingBuild();

    await cache.read("summary", fileRef("/a.jsonl"), counter.build);
    await cache.read("summary", fileRef("/a.jsonl"), counter.build);

    expect(counter.calls).toBe(2);
  });

  it("returns a build that read undeclared files but does not keep it", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const counter = new CountingBuild("s1", false);

    const first = await cache.read("detail", fileRef("/a.jsonl"), counter.build);
    await cache.read("detail", fileRef("/a.jsonl"), counter.build);

    expect(idsOf(first)).toEqual(["s1#1"]);
    expect(counter.calls).toBe(2);
    expect(cache.stats().details.entries).toBe(0);
  });

  // Inputs that are not files (provider options, database rows) reach the
  // version through the file's variant.
  it("builds again when the variant changes, and serves each variant's value while it holds", async () => {
    const files = new FakeFiles().set("/a.har", stampOf(10));
    const cache = cacheOver(files);
    const counter = new CountingBuild();

    const gapA = await cache.read("detail", { path: "/a.har", variant: "1800000:anthropic" }, counter.build);
    const gapAAgain = await cache.read("detail", { path: "/a.har", variant: "1800000:anthropic" }, counter.build);
    const gapB = await cache.read("detail", { path: "/a.har", variant: "60000:anthropic" }, counter.build);
    const none = await cache.read("detail", { path: "/a.har" }, counter.build);

    expect(gapAAgain).toBe(gapA);
    expect([idsOf(gapA), idsOf(gapB), idsOf(none)]).toEqual([["s1#1"], ["s1#2"], ["s1#3"]]);
  });

  it.each([
    ["contains |", "a|b"],
    ["is longer than a salt can be", "x".repeat(256)],
  ])("builds without keeping when the variant %s", async (_label, variant) => {
    const files = new FakeFiles().set("/a.har", stampOf(10));
    const cache = cacheOver(files);
    const counter = new CountingBuild();

    await cache.read("detail", { path: "/a.har", variant }, counter.build);
    await cache.read("detail", { path: "/a.har", variant }, counter.build);

    expect(counter.calls).toBe(2);
    expect(cache.stats().details.entries).toBe(0);
  });
});

describe("FileSessionCache failures and concurrency", () => {
  it("does not keep a rejected build: every caller gets the error and the next read builds again", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const error = new Error("unreadable");
    let calls = 0;
    const build = async (): Promise<SessionBuild> => {
      calls += 1;
      if (calls === 1) throw error;
      return { sessions: [sessionOf("ok")], keepable: true };
    };

    await expect(cache.read("detail", fileRef("/a.jsonl"), build)).rejects.toBe(error);
    const retried = await cache.read("detail", fileRef("/a.jsonl"), build);

    expect(idsOf(retried)).toEqual(["ok"]);
    expect(calls).toBe(2);
  });

  it("shares one build between two concurrent reads of the same file and version", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const pending = deferred<SessionBuild>();
    let calls = 0;
    const build = (): Promise<SessionBuild> => {
      calls += 1;
      return pending.promise;
    };

    const first = cache.read("summary", fileRef("/a.jsonl"), build);
    const second = cache.read("summary", fileRef("/a.jsonl"), build);
    pending.resolve({ sessions: [sessionOf("shared")], keepable: true });

    expect(idsOf(await first)).toEqual(["shared"]);
    expect(idsOf(await second)).toEqual(["shared"]);
    expect(calls).toBe(1);
  });

  it("shares a rejected build with every concurrent caller", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const pending = deferred<SessionBuild>();
    const build = (): Promise<SessionBuild> => pending.promise;
    const error = new Error("boom");

    const first = cache.read("detail", fileRef("/a.jsonl"), build);
    const second = cache.read("detail", fileRef("/a.jsonl"), build);
    pending.reject(error);

    await expect(first).rejects.toBe(error);
    await expect(second).rejects.toBe(error);
  });

  it("keeps the summary and detail tiers apart", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const summary = new CountingBuild("summary");
    const detail = new CountingBuild("detail");

    await cache.read("summary", fileRef("/a.jsonl"), summary.build);
    const read = await cache.read("detail", fileRef("/a.jsonl"), detail.build);

    expect(idsOf(read)).toEqual(["detail#1"]);
    expect(summary.calls).toBe(1);
    expect(detail.calls).toBe(1);
  });

  it("builds without keeping when the file cannot be stated", async () => {
    const files = new FakeFiles().set("/a.jsonl", new Error("EACCES"));
    const cache = cacheOver(files);
    const counter = new CountingBuild();

    await cache.read("summary", fileRef("/a.jsonl"), counter.build);
    const second = await cache.read("summary", fileRef("/a.jsonl"), counter.build);

    expect(idsOf(second)).toEqual(["s1#2"]);
    expect(cache.stats().summaries.entries).toBe(0);
  });

  it("builds without keeping when listing the dependencies fails", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const counter = new CountingBuild();
    const ref: SessionFileRef = {
      path: "/a.jsonl",
      dependencies: () => {
        throw new Error("EACCES");
      },
    };

    await cache.read("summary", ref, counter.build);
    await cache.read("summary", ref, counter.build);

    expect(counter.calls).toBe(2);
  });

  it("builds without keeping when there are more dependencies than a version can hold", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const counter = new CountingBuild();
    const many = Array.from({ length: 10_000 }, (_, index) => `/d/${index}`);

    await cache.read("summary", fileRef("/a.jsonl", many), counter.build);
    await cache.read("summary", fileRef("/a.jsonl", many), counter.build);

    expect(counter.calls).toBe(2);
    // Over the cap nothing is stated beyond the main file.
    expect(files.statCalls.filter((path) => path.startsWith("/d/"))).toEqual([]);
  });

  it("builds without keeping when the path is longer than a key can be", async () => {
    const longPath = `/${"x".repeat(4_096)}`;
    const files = new FakeFiles().set(longPath, stampOf(10));
    const cache = cacheOver(files);
    const counter = new CountingBuild();

    await cache.read("summary", fileRef(longPath), counter.build);
    await cache.read("summary", fileRef(longPath), counter.build);

    expect(counter.calls).toBe(2);
  });
});

describe("FileSessionCache bounds", () => {
  it("weighs a detail entry by the estimated heap of the built sessions, not by its source bytes", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(100)).set("/a/subagents", stampOf(4096)).set("/a/subagents/x", stampOf(50));
    const cache = cacheOver(files);
    let built: SessionBuild | undefined;
    const build = async (): Promise<SessionBuild> => (built = await new CountingBuild().build());

    await cache.read("detail", fileRef("/a.jsonl", ["/a/subagents", "/a/subagents/x"]), build);

    expect(cache.stats().details).toEqual({ entries: 1, weight: estimateRetainedBytes(built!.sessions) });
  });

  // The VS Code provider declares the shared agent-traces.db (hundreds of MiB)
  // as a dependency of every session; it must not count against each entry.
  it("keeps a small session whose shared dependency is larger than the whole budget", async () => {
    const files = new FakeFiles().set("/s.jsonl", stampOf(10)).set("/agent-traces.db", stampOf(600 * 1024 * 1024));
    const cache = cacheOver(files, {
      budget: { summaries: { maxEntries: 2, maxWeight: 2 }, details: { maxEntries: 10, maxWeight: 1024 * 1024 } },
    });
    const counter = new CountingBuild();

    await cache.read("detail", fileRef("/s.jsonl", ["/agent-traces.db"]), counter.build);
    await cache.read("detail", fileRef("/s.jsonl", ["/agent-traces.db"]), counter.build);

    expect(counter.calls).toBe(1);
    expect(cache.stats().details.entries).toBe(1);
  });

  it("weighs a detail entry with the injected weigher, and a summary entry as 1", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(0));
    const weighed: (readonly Session[])[] = [];
    const cache = cacheOver(files, {
      weighDetail: (sessions) => {
        weighed.push(sessions);
        return 7;
      },
    });

    await cache.read("detail", fileRef("/a.jsonl"), new CountingBuild().build);
    await cache.read("summary", fileRef("/a.jsonl"), new CountingBuild().build);

    expect(weighed).toHaveLength(1);
    expect(cache.stats().details.weight).toBe(7);
    expect(cache.stats().summaries).toEqual({ entries: 1, weight: 1 });
  });

  it.each([
    ["0", 0, 1],
    ["a fraction", 2.2, 3],
    ["above the store's limit", 1e20, MAX_WEIGHT_LIMIT],
  ])("rounds a weigher's result of %s into the store's range", async (_label, weight, kept) => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files, {
      budget: { summaries: BUDGET.summaries, details: { maxEntries: 10, maxWeight: MAX_WEIGHT_LIMIT } },
      weighDetail: () => weight,
    });

    await cache.read("detail", fileRef("/a.jsonl"), new CountingBuild().build);

    expect(cache.stats().details.weight).toBe(kept);
  });

  it.each([
    ["NaN", () => Number.NaN],
    ["a throw", () => {
      throw new Error("boom");
    }],
  ])("returns the build without keeping it when the weigher gives %s", async (_label, weighDetail) => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files, { weighDetail });
    const counter = new CountingBuild();

    const read = await cache.read("detail", fileRef("/a.jsonl"), counter.build);

    expect(idsOf(read)).toEqual(["s1#1"]);
    expect(cache.stats().details.entries).toBe(0);
  });

  it("evicts the least recently used entry at the entry bound and the weight bound", async () => {
    const files = new FakeFiles().set("/a", stampOf(1)).set("/b", stampOf(1)).set("/c", stampOf(1));
    const cache = cacheOver(files, {
      budget: { summaries: { maxEntries: 2, maxWeight: 2 }, details: { maxEntries: 10, maxWeight: 1_000 } },
      weighDetail: () => 400,
    });
    const counter = new CountingBuild();

    for (const path of ["/a", "/b", "/c"]) {
      await cache.read("summary", fileRef(path), counter.build);
      await cache.read("detail", fileRef(path), counter.build);
    }

    expect(cache.stats().summaries).toEqual({ entries: 2, weight: 2 });
    expect(cache.stats().details).toEqual({ entries: 2, weight: 800 });
    const before = counter.calls;
    await cache.read("detail", fileRef("/a"), counter.build);
    expect(counter.calls).toBe(before + 1);
  });

  it("returns a value heavier than the whole budget without keeping it", async () => {
    const files = new FakeFiles().set("/big", stampOf(1));
    const cache = cacheOver(files, {
      budget: { summaries: { maxEntries: 2, maxWeight: 2 }, details: { maxEntries: 10, maxWeight: 1_000 } },
      weighDetail: () => 5_000,
    });
    const counter = new CountingBuild();

    const read = await cache.read("detail", fileRef("/big"), counter.build);

    expect(idsOf(read)).toEqual(["s1#1"]);
    expect(cache.stats().details.entries).toBe(0);
  });
});

describe("FileSessionCache listing and id index", () => {
  it("sweeps entries of files the listing no longer finds, in both tiers", async () => {
    const files = new FakeFiles().set("/a", stampOf(1)).set("/b", stampOf(1));
    const cache = cacheOver(files);
    for (const path of ["/a", "/b"]) {
      await cache.read("summary", fileRef(path), new CountingBuild().build);
      await cache.read("detail", fileRef(path), new CountingBuild().build);
    }

    cache.completeListing(["/b"], new Map());

    expect(cache.stats().summaries.entries).toBe(1);
    expect(cache.stats().details.entries).toBe(1);
  });

  it("answers ids from the last listing only", () => {
    const cache = cacheOver(new FakeFiles());

    cache.completeListing(["/a", "/b"], new Map([["id-a", "/a"], ["id-b", "/b"]]));
    expect(cache.pathOfId("id-a")).toBe("/a");

    cache.completeListing(["/b"], new Map([["id-b2", "/b"]]));
    expect(cache.pathOfId("id-a")).toBeUndefined();
    expect(cache.pathOfId("id-b")).toBeUndefined();
    expect(cache.pathOfId("id-b2")).toBe("/b");
  });
});

describe("FileSessionCache construction", () => {
  it.each(["a|b", "x".repeat(257)])("refuses the salt %s", (salt) => {
    expect(() => cacheOver(new FakeFiles(), { salt })).toThrow(RangeError);
  });

  it("refuses an invalid budget", () => {
    expect(() => cacheOver(new FakeFiles(), { budget: { ...BUDGET, details: { maxEntries: 0, maxWeight: 1 } } })).toThrow(RangeError);
  });

  it.each([-1, 1.5, 86_400_001])("refuses the settle window %s", (settleWindowMs) => {
    expect(() => cacheOver(new FakeFiles(), { settleWindowMs })).toThrow(RangeError);
  });

  it("deep-freezes kept values when asked, so a caller that mutates one fails loudly", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files, { freezeValues: true });

    const [session] = (await cache.read("detail", fileRef("/a.jsonl"), new CountingBuild().build)) ?? [];

    expect(Object.isFrozen(session)).toBe(true);
    expect(Object.isFrozen((session as unknown as { nested: { turns: object[] } }).nested.turns[0])).toBe(true);
  });
});

describe("NoSessionCache", () => {
  it("builds on every read, keeps nothing and indexes no id", async () => {
    const cache: SessionCache = new NoSessionCache();
    const counter = new CountingBuild();

    await cache.read("summary", fileRef("/a"), counter.build);
    const second = await cache.read("summary", fileRef("/a"), counter.build);
    cache.completeListing(["/a"], new Map([["id", "/a"]]));

    expect(idsOf(second)).toEqual(["s1#2"]);
    expect(cache.pathOfId("id")).toBeUndefined();
  });
});

// Session cache §13: a cost read holds only what cost answers need. It shares
// the detail tier's budget and slot per file: a detail value serves a cost
// read, a cost value never serves a detail read, and a detail build replaces it.
describe("FileSessionCache cost tier", () => {
  it("keeps a cost build and serves the next cost read from it", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const cost = new CountingBuild("cost");

    await cache.read("cost", fileRef("/a.jsonl"), cost.build);
    const read = await cache.read("cost", fileRef("/a.jsonl"), cost.build);

    expect(idsOf(read)).toEqual(["cost#1"]);
    expect(cost.calls).toBe(1);
    expect([cache.stats().details.entries, cache.stats().costs.entries]).toEqual([0, 1]);
  });

  it("never serves a cost value to a detail read; the detail build replaces it", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const cost = new CountingBuild("cost");
    const detail = new CountingBuild("detail");

    await cache.read("cost", fileRef("/a.jsonl"), cost.build);
    const read = await cache.read("detail", fileRef("/a.jsonl"), detail.build);
    const again = await cache.read("detail", fileRef("/a.jsonl"), detail.build);

    expect(idsOf(read)).toEqual(["detail#1"]);
    expect(idsOf(again)).toEqual(["detail#1"]);
    expect(detail.calls).toBe(1);
    expect([cache.stats().details.entries, cache.stats().costs.entries]).toEqual([1, 0]);
  });

  it("serves a cost read from a held detail value without building", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const cost = new CountingBuild("cost");
    const detail = new CountingBuild("detail");

    await cache.read("detail", fileRef("/a.jsonl"), detail.build);
    const read = await cache.read("cost", fileRef("/a.jsonl"), cost.build);
    const full = await cache.read("detail", fileRef("/a.jsonl"), detail.build);

    expect(idsOf(read)).toEqual(["detail#1"]);
    expect(idsOf(full)).toEqual(["detail#1"]);
    expect([cost.calls, detail.calls]).toEqual([0, 1]);
  });

  it("shares a detail build in flight with a cost read of the same file", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const pending = deferred<SessionBuild>();
    const cost = new CountingBuild("cost");

    const full = cache.read("detail", fileRef("/a.jsonl"), () => pending.promise);
    const read = cache.read("cost", fileRef("/a.jsonl"), cost.build);
    pending.resolve({ sessions: [sessionOf("detail")], keepable: true });

    expect(idsOf(await read)).toEqual(["detail"]);
    expect(idsOf(await full)).toEqual(["detail"]);
    expect(cost.calls).toBe(0);
    expect([cache.stats().details.entries, cache.stats().costs.entries]).toEqual([1, 0]);
  });

  it("builds again for a cost read once the file changes, even over a detail value", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const cost = new CountingBuild("cost");

    await cache.read("detail", fileRef("/a.jsonl"), new CountingBuild("detail").build);
    files.set("/a.jsonl", stampOf(11));
    const read = await cache.read("cost", fileRef("/a.jsonl"), cost.build);

    expect(idsOf(read)).toEqual(["cost#1"]);
  });

  it("weighs a cost entry like a detail entry, against the same budget", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10)).set("/b.jsonl", stampOf(10)).set("/c.jsonl", stampOf(10));
    const weights: Record<string, number> = { "detail#1": 4, "cost#1": 5 };
    const cache = cacheOver(files, {
      budget: { summaries: BUDGET.summaries, details: { maxEntries: 10, maxWeight: 10 } },
      weighDetail: (sessions) => weights[sessions[0]!.id.replace(/^[ab]-/, "")] ?? 0,
    });

    await cache.read("detail", fileRef("/a.jsonl"), new CountingBuild("a-detail").build);
    await cache.read("cost", fileRef("/b.jsonl"), new CountingBuild("b-cost").build);
    expect(cache.stats()).toMatchObject({ details: { entries: 1, weight: 4 }, costs: { entries: 1, weight: 5 } });

    // A third entry of weight 5 leaves room for only one of the two before it.
    await cache.read("cost", fileRef("/c.jsonl"), new CountingBuild("b-cost").build);
    expect(cache.stats()).toMatchObject({ details: { entries: 0, weight: 0 }, costs: { entries: 2, weight: 10 } });
  });

  it("drops a cost entry with the detail entries when the listing no longer finds its file", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);

    await cache.read("cost", fileRef("/a.jsonl"), new CountingBuild("cost").build);
    cache.completeListing([], new Map());

    expect(cache.stats().costs.entries).toBe(0);
  });
});

describe("NoSessionCache cost reads", () => {
  it("builds on every cost read", async () => {
    const cache: SessionCache = new NoSessionCache();
    const cost = new CountingBuild("cost");

    await cache.read("cost", fileRef("/a.jsonl"), cost.build);
    await cache.read("cost", fileRef("/a.jsonl"), cost.build);

    expect(cost.calls).toBe(2);
  });
});

// Session cache §13: a listing parses every file once; a provider whose
// summary is its cost session without the turns hands the cost sessions over
// with the summary, so the cost reads after a listing build nothing.
describe("FileSessionCache cost sessions from a summary build", () => {
  const withCost = (id: string, keepable = true) => {
    let calls = 0;
    return {
      calls: () => calls,
      build: async (): Promise<SessionBuild> => {
        calls += 1;
        return { sessions: [sessionOf(`${id}-summary`)], keepable, cost: [sessionOf(`${id}-cost`)] };
      },
    };
  };

  it("keeps the cost sessions in the cost tier and serves the next cost read from them", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const summary = withCost("a");
    const cost = new CountingBuild("cost");

    const listed = await cache.read("summary", fileRef("/a.jsonl"), summary.build);
    const read = await cache.read("cost", fileRef("/a.jsonl"), cost.build);

    expect(idsOf(listed)).toEqual(["a-summary"]);
    expect(idsOf(read)).toEqual(["a-cost"]);
    expect([summary.calls(), cost.calls]).toEqual([1, 0]);
    expect(cache.stats()).toMatchObject({ summaries: { entries: 1, weight: 1 }, details: { entries: 0 }, costs: { entries: 1 } });
  });

  it("never serves the cost sessions to a detail read", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const detail = new CountingBuild("detail");

    await cache.read("summary", fileRef("/a.jsonl"), withCost("a").build);
    const read = await cache.read("detail", fileRef("/a.jsonl"), detail.build);

    expect(idsOf(read)).toEqual(["detail#1"]);
  });

  it("keeps a held detail value rather than the cost sessions", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);
    const detail = new CountingBuild("detail");

    await cache.read("detail", fileRef("/a.jsonl"), detail.build);
    await cache.read("summary", fileRef("/a.jsonl"), withCost("a").build);
    const full = await cache.read("detail", fileRef("/a.jsonl"), detail.build);

    expect(idsOf(full)).toEqual(["detail#1"]);
    expect(detail.calls).toBe(1);
    expect(cache.stats().costs.entries).toBe(0);
  });

  it("keeps no cost sessions from a build that is not kept", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10)).set("/b.jsonl", stampOf(10, NOW - 1));
    const cache = cacheOver(files);

    await cache.read("summary", fileRef("/a.jsonl"), withCost("a", false).build);
    await cache.read("summary", fileRef("/b.jsonl"), withCost("b").build);

    expect(cache.stats()).toMatchObject({ summaries: { entries: 0 }, costs: { entries: 0 } });
  });

  it("returns only the summary sessions", async () => {
    const files = new FakeFiles().set("/a.jsonl", stampOf(10));
    const cache = cacheOver(files);

    const first = await cache.read("summary", fileRef("/a.jsonl"), withCost("a").build);
    const second = await cache.read("summary", fileRef("/a.jsonl"), withCost("a").build);

    expect(idsOf(first)).toEqual(["a-summary"]);
    expect(idsOf(second)).toEqual(["a-summary"]);
  });
});
