// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { appendFileSync, cpSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { FileSessionCache, type SessionCacheBudget } from "../log-providers/session-cache/file-session-cache.js";
import { STANDALONE_SESSION_CACHE_BUDGET } from "../log-providers/session-cache/session-cache-budgets.js";
import {
  NoSessionCache,
  type SessionBuild,
  type SessionCache,
  type SessionFileRef,
  type SessionTier,
} from "../log-providers/session-cache/session-cache.js";
import { readClaudeCodeSubagentAudit, type ClaudeCodeSubagentAuditReader } from "./claude-code-subagent-audit.js";
import { ClaudeCodeLogProvider } from "./claude-code-log-provider.js";
import { computeClaudeCodeFileHash } from "./session-id.js";
import { copySubagentFixtureCase } from "./subagent-fixture-builders.js";

// Task 6.2b, design §8: the Claude Code provider with the session cache on.
// Each "edit a log" case runs on a temporary copy; the cache's clock runs an
// hour ahead so the copies count as settled (a copy's ctime is always now,
// and no call can set it back), except in case 6, which needs the real clock.

const fixturesRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../fixtures/claude-code");
const subagentCasesDir = path.join(fixturesRoot, "subagents");
const PROJECT = "-home-dev-project";
// A whole second, so utimes can restore it exactly.
const FIXED_MTIME_S = 1_790_000_000;

const settledClock = (): number => Date.now() + 3_600_000;

const tempDirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "cc-session-cache-"));
  tempDirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Counts the builds the provider asks for, per tier, and passes everything else through. */
class CountingCache implements SessionCache {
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

function countingCache(options: { now?: () => number; budget?: SessionCacheBudget } = {}): CountingCache {
  return new CountingCache(
    new FileSessionCache({
      salt: "cc1",
      budget: options.budget ?? STANDALONE_SESSION_CACHE_BUDGET,
      now: options.now ?? settledClock,
      freezeValues: true,
    }),
  );
}

function copyMainFixtures(): { root: string; project: string } {
  const root = tempDir();
  cpSync(path.join(fixturesRoot, PROJECT), path.join(root, PROJECT), { recursive: true });
  return { root, project: path.join(root, PROJECT) };
}

function cachedAndPlain(root: string, cache: SessionCache = countingCache()) {
  return {
    cached: new ClaudeCodeLogProvider({ projectsDirPath: root, sessionCache: cache }),
    plain: new ClaudeCodeLogProvider({ projectsDirPath: root, sessionCache: new NoSessionCache() }),
  };
}

async function summaryOf(provider: ClaudeCodeLogProvider, filePath: string): Promise<Session | undefined> {
  const id = computeClaudeCodeFileHash(filePath);
  return (await provider.listSessions()).find((session) => session.id === id);
}

const turnOutputs = (session: Session | null): (number | null)[] =>
  session?.turns.map((turn) => (turn.usage.output.known ? turn.usage.output.value : null)) ?? [];

// The strongest freshness check: whatever was cached, the result equals a
// provider that reads every file again.
async function expectSameAsUncached(cached: ClaudeCodeLogProvider, plain: ClaudeCodeLogProvider): Promise<void> {
  const list = await plain.listSessions();
  expect(await cached.listSessions()).toEqual(list);
  for (const { id } of list) expect(await cached.readSession(id)).toEqual(await plain.readSession(id));
}

function setFixedMtime(filePath: string): void {
  utimesSync(filePath, FIXED_MTIME_S, FIXED_MTIME_S);
}

describe("ClaudeCodeLogProvider with the session cache: edit a log, expect fresh data", () => {
  it("1. shows a turn appended to a warm session in the list and the detail", async () => {
    const { root, project } = copyMainFixtures();
    const file = path.join(project, "normal-session.jsonl");
    const lines = readFileSync(file, "utf8").split("\n").filter((line) => line !== "");
    writeFileSync(file, `${lines.slice(0, 15).join("\n")}\n`);
    const cache = countingCache();
    const { cached, plain } = cachedAndPlain(root, cache);
    const before = await summaryOf(cached, file);
    await cached.readSession(before?.id ?? "");
    await summaryOf(cached, file);
    await cached.readSession(before?.id ?? "");
    expect(before?.turnCount).toBe(1);
    expect([cache.count("summary", file), cache.count("detail", file)]).toEqual([1, 1]);

    appendFileSync(file, `${lines.slice(15).join("\n")}\n`);
    const after = await summaryOf(cached, file);
    const detail = await cached.readSession(after?.id ?? "");

    expect(after?.turnCount).toBe(2);
    expect(turnOutputs(detail)).toEqual([460, 210]);
    expect(await cached.readSession(before?.id ?? "")).toBeNull();
    await expectSameAsUncached(cached, plain);
  });

  it("2. shows a same-size rewrite whose mtime was restored", async () => {
    const { root, project } = copyMainFixtures();
    const file = path.join(project, "normal-session.jsonl");
    setFixedMtime(file);
    const { cached, plain } = cachedAndPlain(root);
    const before = await summaryOf(cached, file);
    expect(turnOutputs(await cached.readSession(before?.id ?? ""))).toEqual([460, 210]);

    const content = readFileSync(file, "utf8");
    const rewritten = content.replaceAll('"output_tokens": 210', '"output_tokens": 987').replaceAll("Add widget form validation", "Add widget form VALIDATION");
    expect(rewritten.length).toBe(content.length);
    writeFileSync(file, rewritten);
    setFixedMtime(file);

    const after = await summaryOf(cached, file);
    expect(after?.id).toBe(before?.id);
    expect(after?.title).toBe("Add widget form VALIDATION");
    expect(turnOutputs(await cached.readSession(before?.id ?? ""))).toEqual([460, 987]);
    await expectSameAsUncached(cached, plain);
  });

  it("3. shows a file replaced by a rename with the old mtime", async () => {
    const { root, project } = copyMainFixtures();
    const file = path.join(project, "normal-session.jsonl");
    setFixedMtime(file);
    const { cached, plain } = cachedAndPlain(root);
    const before = await summaryOf(cached, file);
    await cached.readSession(before?.id ?? "");

    const replacement = path.join(project, "normal-session.tmp");
    writeFileSync(replacement, readFileSync(file, "utf8").replaceAll('"output_tokens": 210', '"output_tokens": 987'));
    setFixedMtime(replacement);
    renameSync(replacement, file);

    expect((await summaryOf(cached, file))?.id).toBe(before?.id);
    expect(turnOutputs(await cached.readSession(before?.id ?? ""))).toEqual([460, 987]);
    await expectSameAsUncached(cached, plain);
  });

  it("4. drops a deleted file from the list, the index and the tiers", async () => {
    const { root, project } = copyMainFixtures();
    const file = path.join(project, "normal-session.jsonl");
    const cache = countingCache();
    const { cached, plain } = cachedAndPlain(root, cache);
    const before = await summaryOf(cached, file);
    await cached.readSession(before?.id ?? "");
    const fileCount = readdirSync(project).length;
    expect(cache.inner.stats().summaries.entries).toBe(fileCount);

    rmSync(file);
    const list = await cached.listSessions();

    expect(list.map((session) => session.id)).not.toContain(before?.id);
    expect(await cached.readSession(before?.id ?? "")).toBeNull();
    expect(cache.inner.stats().summaries.entries).toBe(fileCount - 1);
    expect(cache.inner.stats().details.entries).toBe(0);
    await expectSameAsUncached(cached, plain);
  });

  it("5. builds again when a subagent file is touched, rewritten at the same size or added", async () => {
    const copy = copySubagentFixtureCase("linked-run", tempDir());
    const transcript = path.join(copy.subagentsDir, "agent-a111111111111111a.jsonl");
    setFixedMtime(transcript);
    const cache = countingCache();
    const { cached, plain } = cachedAndPlain(copy.projectsDir, cache);
    const [summary] = await cached.listSessions();
    const id = summary?.id ?? "";
    await cached.readSession(id);
    await cached.listSessions();
    await cached.readSession(id);
    expect([cache.count("summary"), cache.count("detail")]).toEqual([1, 1]);

    utimesSync(transcript, FIXED_MTIME_S + 10, FIXED_MTIME_S + 10);
    await cached.listSessions();
    await cached.readSession(id);
    expect([cache.count("summary"), cache.count("detail")]).toEqual([2, 2]);

    const content = readFileSync(transcript, "utf8");
    writeFileSync(transcript, content.replaceAll('"output_tokens":60', '"output_tokens":95'));
    utimesSync(transcript, FIXED_MTIME_S + 10, FIXED_MTIME_S + 10);
    const [rewritten] = await cached.listSessions();
    expect(rewritten?.subagentSpend).not.toEqual(summary?.subagentSpend);
    await expectSameAsUncached(cached, plain);

    const builds = cache.count("summary");
    writeFileSync(path.join(copy.subagentsDir, "agent-b222222222222222b.jsonl"), content);
    await cached.listSessions();
    expect(cache.count("summary")).toBe(builds + 1);
    await expectSameAsUncached(cached, plain);
  });

  it("6. builds a file changed within the settle window on every call", async () => {
    const { root, project } = copyMainFixtures();
    const cache = countingCache({ now: Date.now });
    const { cached } = cachedAndPlain(root, cache);
    const fileCount = readdirSync(project).length;

    const [first] = await cached.listSessions();
    await cached.listSessions();
    await cached.readSession(first?.id ?? "");
    await cached.readSession(first?.id ?? "");

    expect(cache.count("summary")).toBe(2 * fileCount);
    expect(cache.count("detail")).toBe(2);
    expect(cache.inner.stats().summaries.entries).toBe(0);
  });
});

describe("ClaudeCodeLogProvider with the session cache: reuse", () => {
  it("builds each file once for two consecutive lists and for two concurrent ones", async () => {
    const { root, project } = copyMainFixtures();
    const cache = countingCache();
    const { cached } = cachedAndPlain(root, cache);
    const fileCount = readdirSync(project).length;

    const [a, b] = await Promise.all([cached.listSessions(), cached.listSessions()]);
    const c = await cached.listSessions();

    expect(cache.count("summary")).toBe(fileCount);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });

  it("builds a session's detail once for two concurrent reads", async () => {
    const { root } = copyMainFixtures();
    const cache = countingCache();
    const { cached } = cachedAndPlain(root, cache);
    const [first] = await cached.listSessions();

    const [x, y] = await Promise.all([cached.readSession(first?.id ?? ""), cached.readSession(first?.id ?? "")]);

    expect(cache.count("detail")).toBe(1);
    expect(y).toEqual(x);
  });

  it("does not keep a failed build: the next read builds again and succeeds", async () => {
    const { root } = copyMainFixtures();
    const cache = countingCache();
    let auditCalls = 0;
    const subagentAudit: ClaudeCodeSubagentAuditReader = async (input) => {
      auditCalls += 1;
      if (auditCalls === 1) throw new Error("transient read failure");
      return readClaudeCodeSubagentAudit(input);
    };
    const provider = new ClaudeCodeLogProvider({ projectsDirPath: root, sessionCache: cache, subagentAudit });
    const [first] = await provider.listSessions();

    await expect(provider.readSession(first?.id ?? "")).rejects.toThrow("transient read failure");
    const retried = await provider.readSession(first?.id ?? "");

    expect(retried?.id).toBe(first?.id);
    expect(cache.count("detail")).toBe(2);
  });

  it("keeps unavailable usage unavailable, never 0, through a warm read", async () => {
    const { root, project } = copyMainFixtures();
    const file = path.join(project, "no-usage-session.jsonl");
    const { cached, plain } = cachedAndPlain(root);
    const summary = await summaryOf(cached, file);

    await cached.readSession(summary?.id ?? "");
    const warm = await cached.readSession(summary?.id ?? "");

    expect(summary?.usageDataAvailable).toBe(false);
    expect(warm?.turns.length).toBeGreaterThan(0);
    for (const turn of warm?.turns ?? []) {
      expect(turn.usage.output).toEqual({ known: false, reason: expect.any(String) });
    }
    expect(warm).toEqual(await plain.readSession(summary?.id ?? ""));
  });

  it("does not keep a build that read other sessions' subagent folders (plan D7)", async () => {
    const copy = copySubagentFixtureCase("missing-transcript", tempDir());
    const cache = countingCache();
    const { cached, plain } = cachedAndPlain(copy.projectsDir, cache);

    await cached.listSessions();
    await cached.listSessions();

    expect(cache.count("summary")).toBe(2);
    await expectSameAsUncached(cached, plain);
  });
});

describe("ClaudeCodeLogProvider with the session cache: equal to no cache", () => {
  const subagentCases = readdirSync(subagentCasesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const roots: [string, string][] = [
    ["the main fixtures", fixturesRoot],
    ...subagentCases.map((name): [string, string] => [`subagents/${name}`, path.join(subagentCasesDir, name)]),
  ];

  // Read in place: nothing writes, and values are frozen so a mutation throws.
  it.each(roots)("returns the same list, sessions, turns and traces for %s, cold and warm", async (_label, root) => {
    const { cached, plain } = cachedAndPlain(root);
    const list = await plain.listSessions();
    expect(list.length).toBeGreaterThan(0);

    for (let pass = 0; pass < 2; pass += 1) {
      expect(await cached.listSessions()).toEqual(list);
      for (const { id } of list) {
        expect(await cached.readSession(id)).toEqual(await plain.readSession(id));
        expect(await cached.readTurnDetail(id, 0)).toEqual(await plain.readTurnDetail(id, 0));
        expect(await cached.readRequestTrace(id)).toEqual(await plain.readRequestTrace(id));
        expect(await cached.readCacheBreakTrace(id)).toEqual(await plain.readCacheBreakTrace(id));
      }
    }
  });

  it("returns the same data within a tiny budget, and stays within it", async () => {
    const budget = { summaries: { maxEntries: 2, maxWeight: 2 }, details: { maxEntries: 1, maxWeight: 64 * 1024 } };
    const cache = countingCache({ budget });
    const { cached, plain } = cachedAndPlain(fixturesRoot, cache);

    await expectSameAsUncached(cached, plain);
    await expectSameAsUncached(cached, plain);

    const stats = cache.inner.stats();
    expect(stats.summaries.entries).toBeLessThanOrEqual(2);
    expect(stats.details.entries).toBeLessThanOrEqual(1);
    expect(stats.details.weight).toBeLessThanOrEqual(64 * 1024);
  });

  it("reads one session's files with no cache given, as before", async () => {
    const provider = new ClaudeCodeLogProvider({ projectsDirPath: fixturesRoot });
    const file = path.join(fixturesRoot, PROJECT, "normal-session.jsonl");

    const session = await provider.readSession(computeClaudeCodeFileHash(file));

    expect(turnOutputs(session)).toEqual([460, 210]);
    expect(statSync(file).isFile()).toBe(true);
  });
});
