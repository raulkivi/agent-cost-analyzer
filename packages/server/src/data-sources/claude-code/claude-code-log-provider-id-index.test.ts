// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { appendFileSync, cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FileSessionCache, statFileStamp } from "../log-providers/session-cache/file-session-cache.js";
import { STANDALONE_SESSION_CACHE_BUDGET } from "../log-providers/session-cache/session-cache-budgets.js";
import { NoSessionCache } from "../log-providers/session-cache/session-cache.js";
import { ClaudeCodeLogProvider } from "./claude-code-log-provider.js";

// Task 6.2b, design §8 "Id index": the guard against the quadratic lookup
// coming back. Before the index, every readSession listed and stated every
// file and hashed files until one matched (55% of a dashboard call at 2000
// sessions, design §1.4).
const counts = vi.hoisted(() => ({ scans: 0, hashes: 0 }));
vi.mock("./session-id.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./session-id.js")>();
  return {
    ...actual,
    indexClaudeCodeSessionIds: (files: readonly string[]) => {
      counts.scans += 1;
      return actual.indexClaudeCodeSessionIds(files);
    },
    computeClaudeCodeFileHash: (file: string) => {
      counts.hashes += 1;
      return actual.computeClaudeCodeFileHash(file);
    },
  };
});

const fixturesRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../fixtures/claude-code");
const PROJECT = "-home-dev-project";
const fileCount = readdirSync(path.join(fixturesRoot, PROJECT)).length;

function providerWithStatCount(root: string) {
  const stats: string[] = [];
  const cache = new FileSessionCache({
    salt: "cc1",
    budget: STANDALONE_SESSION_CACHE_BUDGET,
    now: () => Date.now() + 3_600_000,
    stat: (filePath) => {
      stats.push(filePath);
      return statFileStamp(filePath);
    },
  });
  return { provider: new ClaudeCodeLogProvider({ projectsDirPath: root, sessionCache: cache }), stats };
}

const tempDirs: string[] = [];
beforeEach(() => {
  counts.scans = 0;
  counts.hashes = 0;
});
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("ClaudeCodeLogProvider id index", () => {
  it("reads a listed session by stating only its file and subagents folder, with no scan", async () => {
    const { provider, stats } = providerWithStatCount(fixturesRoot);
    const ids = (await provider.listSessions()).map((session) => session.id);
    expect(ids).toHaveLength(fileCount);

    stats.length = 0;
    counts.hashes = 0;
    for (const id of ids) expect((await provider.readSession(id))?.id).toBe(id);
    expect(counts.scans).toBe(0);
    // Each cold detail build hashes its own file for the id it carries.
    expect(counts.hashes).toBe(fileCount);
    expect(stats).toHaveLength(2 * fileCount);

    stats.length = 0;
    counts.hashes = 0;
    for (const id of ids) await provider.readSession(id);
    expect(counts.scans).toBe(0);
    expect(counts.hashes).toBe(0);
    expect(stats).toHaveLength(2 * fileCount);
  });

  it("scans once for an id it does not know, and returns null", async () => {
    const { provider } = providerWithStatCount(fixturesRoot);
    await provider.listSessions();

    expect(await provider.readSession("0000000000000000")).toBeNull();
    expect(counts.scans).toBe(1);
  });

  it("finds an id with one scan before any listing, then from the index", async () => {
    const { provider: lister } = providerWithStatCount(fixturesRoot);
    const ids = (await lister.listSessions()).map((session) => session.id);
    const { provider } = providerWithStatCount(fixturesRoot);
    counts.scans = 0;

    for (const id of ids) expect((await provider.readSession(id))?.id).toBe(id);

    expect(counts.scans).toBe(1);
  });

  it("returns null for an id from before an edit, and finds the new one", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "cc-id-index-"));
    tempDirs.push(root);
    cpSync(path.join(fixturesRoot, PROJECT), path.join(root, PROJECT), { recursive: true });
    const file = path.join(root, PROJECT, "normal-session.jsonl");
    const { provider } = providerWithStatCount(root);
    const before = (await provider.listSessions()).map((session) => session.id);

    appendFileSync(file, "\n");
    const after = (await provider.listSessions()).map((session) => session.id);
    const [oldId] = before.filter((id) => !after.includes(id));
    const [newId] = after.filter((id) => !before.includes(id));

    expect(await provider.readSession(oldId ?? "")).toBeNull();
    expect((await provider.readSession(newId ?? ""))?.id).toBe(newId);
  });

  it("resolves the turn and trace readers from the index, checking the one file's id", async () => {
    const { provider } = providerWithStatCount(fixturesRoot);
    const [first] = await provider.listSessions();
    counts.hashes = 0;

    await provider.readTurnDetail(first?.id ?? "", 0);
    await provider.readRequestTrace(first?.id ?? "");
    await provider.readCacheBreakTrace(first?.id ?? "");

    expect(counts.scans).toBe(0);
    expect(counts.hashes).toBe(3);
  });

  it("scans on every read with the cache off, as before the index", async () => {
    const provider = new ClaudeCodeLogProvider({ projectsDirPath: fixturesRoot, sessionCache: new NoSessionCache() });
    const [first] = await provider.listSessions();

    await provider.readSession(first?.id ?? "");
    await provider.readSession(first?.id ?? "");

    expect(counts.scans).toBe(2);
  });
});
