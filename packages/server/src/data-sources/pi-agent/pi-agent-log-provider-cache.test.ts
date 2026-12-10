// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { appendFileSync, copyFileSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { NoSessionCache, type SessionCache } from "../log-providers/session-cache/session-cache.js";
import { describeLogProviderContract } from "../log-providers/contract.js";
import { countingSessionCache, type CountingSessionCache } from "../../test-support/counting-session-cache.js";
import { PiAgentLogProvider, PI_SESSION_CACHE_SALT } from "./pi-agent-log-provider.js";
import { computePiFileHash } from "./session-id.js";

// Task 6.2b, design §8: the pi provider with the session cache on. Each "edit
// a log" case runs on a temporary copy; the cache's clock runs an hour ahead
// so the copies count as settled, except in case 6, which needs the real clock.

const fixturesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../fixtures/pi-agent");
const generatedDir = path.join(fixturesDir, "generated");
// A whole second, so utimes can restore it exactly.
const FIXED_MTIME_S = 1_790_000_000;

const tempDirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "pi-session-cache-"));
  tempDirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const piCache = (options: { now?: () => number; budget?: Parameters<typeof countingSessionCache>[0]["budget"] } = {}): CountingSessionCache =>
  countingSessionCache({ salt: PI_SESSION_CACHE_SALT, ...options });

/** The top-level hand-written fixtures, copied flat. */
function copyFixtures(): string {
  const root = tempDir();
  for (const name of readdirSync(fixturesDir)) {
    if (name.endsWith(".jsonl")) copyFileSync(path.join(fixturesDir, name), path.join(root, name));
  }
  return root;
}

function providers(root: string, cache: SessionCache = piCache(), systemPromptLogPath: string | null = null) {
  return {
    cached: new PiAgentLogProvider({ sessionsDirPath: root, systemPromptLogPath, sessionCache: cache }),
    plain: new PiAgentLogProvider({ sessionsDirPath: root, systemPromptLogPath, sessionCache: new NoSessionCache() }),
  };
}

async function sessionsOfFile(provider: PiAgentLogProvider, filePath: string): Promise<Session[]> {
  const hash = computePiFileHash(filePath);
  return (await provider.listSessions()).filter((session) => session.id.startsWith(hash));
}

const turnOutputs = (session: Session | null): (number | null)[] =>
  session?.turns.map((turn) => (turn.usage.output.known ? turn.usage.output.value : null)) ?? [];

// The strongest freshness check: whatever was cached, every read equals a
// provider that reads every file again.
async function expectSameAsUncached(cached: PiAgentLogProvider, plain: PiAgentLogProvider): Promise<void> {
  const list = await plain.listSessions();
  expect(await cached.listSessions()).toEqual(list);
  for (const { id } of list) {
    expect(await cached.readSession(id)).toEqual(await plain.readSession(id));
    expect(await cached.readTurnDetail(id, 0)).toEqual(await plain.readTurnDetail(id, 0));
    expect(await cached.lookupSystemPromptText(id)).toEqual(await plain.lookupSystemPromptText(id));
  }
}

function setFixedMtime(filePath: string): void {
  utimesSync(filePath, FIXED_MTIME_S, FIXED_MTIME_S);
}

// The generated sidecar records name a placeholder path; point them at the copy.
function sidecarLinesFor(stem: string, sessionFile: string): string {
  return readFileSync(path.join(generatedDir, `${stem}.system-prompts.jsonl`), "utf8")
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.stringify({ ...(JSON.parse(line) as object), sessionFile }))
    .join("\n")
    .concat("\n");
}

describe("PiAgentLogProvider with the session cache: edit a log, expect fresh data", () => {
  it("1. shows a turn appended to a warm session in the list and the detail", async () => {
    const root = copyFixtures();
    const file = path.join(root, "normal-session.jsonl");
    const lines = readFileSync(file, "utf8").split("\n").filter((line) => line !== "");
    writeFileSync(file, `${lines.slice(0, 6).join("\n")}\n`);
    const cache = piCache();
    const { cached, plain } = providers(root, cache);
    const [before] = await sessionsOfFile(cached, file);
    await cached.readSession(before?.id ?? "");
    await sessionsOfFile(cached, file);
    await cached.readSession(before?.id ?? "");
    expect(before?.turnCount).toBe(1);
    expect([cache.count("summary", file), cache.count("detail", file)]).toEqual([1, 1]);

    appendFileSync(file, `${lines.slice(6).join("\n")}\n`);
    const [after] = await sessionsOfFile(cached, file);
    const detail = await cached.readSession(after?.id ?? "");

    expect(after?.turnCount).toBe(2);
    expect(turnOutputs(detail)).toHaveLength(2);
    expect(await cached.readSession(before?.id ?? "")).toBeNull();
    await expectSameAsUncached(cached, plain);
  });

  it("2. shows a same-size rewrite whose mtime was restored", async () => {
    const root = copyFixtures();
    const file = path.join(root, "normal-session.jsonl");
    setFixedMtime(file);
    const { cached, plain } = providers(root);
    const [before] = await sessionsOfFile(cached, file);
    const warm = await cached.readSession(before?.id ?? "");

    const content = readFileSync(file, "utf8");
    const rewritten = content.replaceAll('"output":60', '"output":95').replaceAll("my-project", "my-PROJECT");
    expect(rewritten).not.toBe(content);
    expect(rewritten.length).toBe(content.length);
    writeFileSync(file, rewritten);
    setFixedMtime(file);

    const [after] = await sessionsOfFile(cached, file);
    expect(after?.id).toBe(before?.id);
    expect(after?.title).toBe("my-PROJECT");
    expect(turnOutputs(await cached.readSession(before?.id ?? ""))).not.toEqual(turnOutputs(warm));
    await expectSameAsUncached(cached, plain);
  });

  it("3. shows a file replaced by a rename with the old mtime", async () => {
    const root = copyFixtures();
    const file = path.join(root, "normal-session.jsonl");
    setFixedMtime(file);
    const { cached, plain } = providers(root);
    const [before] = await sessionsOfFile(cached, file);
    const warm = await cached.readSession(before?.id ?? "");

    const replacement = path.join(root, "normal-session.tmp");
    writeFileSync(replacement, readFileSync(file, "utf8").replaceAll('"output":60', '"output":95'));
    setFixedMtime(replacement);
    renameSync(replacement, file);

    expect((await sessionsOfFile(cached, file))[0]?.id).toBe(before?.id);
    expect(turnOutputs(await cached.readSession(before?.id ?? ""))).not.toEqual(turnOutputs(warm));
    await expectSameAsUncached(cached, plain);
  });

  it("4. drops a deleted file from the list, the index and the tiers", async () => {
    const root = copyFixtures();
    const file = path.join(root, "normal-session.jsonl");
    const cache = piCache();
    const { cached, plain } = providers(root, cache);
    const [before] = await sessionsOfFile(cached, file);
    await cached.readSession(before?.id ?? "");
    const fileCount = readdirSync(root).length;
    expect(cache.inner.stats().summaries.entries).toBe(fileCount);

    rmSync(file);
    const list = await cached.listSessions();

    expect(list.map((session) => session.id)).not.toContain(before?.id);
    expect(await cached.readSession(before?.id ?? "")).toBeNull();
    expect(cache.inner.stats().summaries.entries).toBe(fileCount - 1);
    expect(cache.inner.stats().details.entries).toBe(0);
    await expectSameAsUncached(cached, plain);
  });

  it("5. builds again when the system prompt sidecar appears, is appended to or rewritten at the same size", async () => {
    const root = tempDir();
    const file = path.join(root, "pi-linear.jsonl");
    copyFileSync(path.join(generatedDir, "pi-linear.jsonl"), file);
    const sidecar = path.join(tempDir(), "system-prompts.jsonl");
    const cache = piCache();
    const { cached, plain } = providers(root, cache, sidecar);
    const [summary] = await cached.listSessions();
    const id = summary?.id ?? "";
    const withoutSidecar = await cached.readSession(id);
    await cached.listSessions();
    await cached.readSession(id);
    expect([cache.count("summary"), cache.count("detail")]).toEqual([1, 1]);

    writeFileSync(sidecar, "");
    await cached.listSessions();
    await cached.readSession(id);
    expect([cache.count("summary"), cache.count("detail")]).toEqual([2, 2]);

    appendFileSync(sidecar, sidecarLinesFor("pi-linear", file));
    setFixedMtime(sidecar);
    const [appended] = await cached.listSessions();
    const withSidecar = await cached.readSession(id);
    expect(withSidecar?.systemPrompt).not.toEqual(withoutSidecar?.systemPrompt);
    expect(appended?.systemPrompt).toEqual(withSidecar?.systemPrompt);
    await expectSameAsUncached(cached, plain);

    const content = readFileSync(sidecar, "utf8");
    const rewritten = content.replace('"cwd":"/', '"cwd":"~');
    expect(rewritten).not.toBe(content);
    expect(rewritten.length).toBe(content.length);
    writeFileSync(sidecar, rewritten);
    setFixedMtime(sidecar);
    const builds = cache.count("detail");
    await cached.readSession(id);
    expect(cache.count("detail")).toBe(builds + 1);
    await expectSameAsUncached(cached, plain);
  });

  it("6. builds a file changed within the settle window on every call", async () => {
    const root = copyFixtures();
    const cache = piCache({ now: Date.now });
    const { cached } = providers(root, cache);
    const fileCount = readdirSync(root).length;

    const [first] = await cached.listSessions();
    await cached.listSessions();
    await cached.readSession(first?.id ?? "");
    await cached.readSession(first?.id ?? "");

    expect(cache.count("summary")).toBe(2 * fileCount);
    expect(cache.count("detail")).toBe(2);
    expect(cache.inner.stats().summaries.entries).toBe(0);
  });
});

describe("PiAgentLogProvider with the session cache: one session per leaf branch", () => {
  it("keeps every branch of a forked file apart, and shows a new branch", async () => {
    const root = copyFixtures();
    const file = path.join(root, "forked-session.jsonl");
    const cache = piCache();
    const { cached, plain } = providers(root, cache);
    const branches = await sessionsOfFile(cached, file);
    expect(branches).toHaveLength(2);
    for (const { id } of branches) expect((await cached.readSession(id))?.id).toBe(id);
    const [first, second] = await Promise.all(branches.map(({ id }) => cached.readSession(id)));
    expect(first?.turns).not.toEqual(second?.turns);
    expect([cache.count("summary", file), cache.count("detail", file)]).toEqual([1, 1]);
    await expectSameAsUncached(cached, plain);

    appendFileSync(file, `${JSON.stringify({ type: "message", id: "f3c", parentId: "f2", message: { role: "user", content: "Try a third way." } })}\n`);
    const after = await sessionsOfFile(cached, file);

    expect(after).toHaveLength(3);
    for (const { id } of branches) expect(await cached.readSession(id)).toBeNull();
    await expectSameAsUncached(cached, plain);
  });

  it("answers an id the list never hands out as the provider without a cache does", async () => {
    const root = copyFixtures();
    const forked = path.join(root, "forked-session.jsonl");
    const normal = path.join(root, "normal-session.jsonl");
    const { cached, plain } = providers(root);
    await cached.listSessions();
    const [branch] = await sessionsOfFile(cached, forked);
    const leafId = branch?.id.split("__branch__")[1] ?? "";

    // A plain file hash for a forked file, and a branch id for an unforked one.
    for (const id of [computePiFileHash(forked), `${computePiFileHash(normal)}__branch__e7`, `${computePiFileHash(normal)}__branch__${leafId}`]) {
      expect(await cached.readSession(id)).toEqual(await plain.readSession(id));
    }
  });
});

describe("PiAgentLogProvider with the session cache: reuse", () => {
  it("builds each file once for two consecutive lists and for two concurrent ones", async () => {
    const root = copyFixtures();
    const cache = piCache();
    const { cached } = providers(root, cache);
    const fileCount = readdirSync(root).length;

    const [a, b] = await Promise.all([cached.listSessions(), cached.listSessions()]);
    const c = await cached.listSessions();

    expect(cache.count("summary")).toBe(fileCount);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });

  it("builds a file's detail once for two concurrent reads", async () => {
    const root = copyFixtures();
    const cache = piCache();
    const { cached } = providers(root, cache);
    const branches = await sessionsOfFile(cached, path.join(root, "forked-session.jsonl"));

    const [x, y] = await Promise.all(branches.map(({ id }) => cached.readSession(id)));

    expect(cache.count("detail")).toBe(1);
    expect([x?.id, y?.id]).toEqual(branches.map(({ id }) => id));
  });

  it("keeps unavailable usage unavailable, never 0, through a warm read", async () => {
    const root = copyFixtures();
    const file = path.join(root, "no-usage-session.jsonl");
    const { cached, plain } = providers(root);
    const [summary] = await sessionsOfFile(cached, file);

    await cached.readSession(summary?.id ?? "");
    const warm = await cached.readSession(summary?.id ?? "");

    expect(summary?.usageDataAvailable).toBe(false);
    expect(warm?.turns.length).toBeGreaterThan(0);
    for (const turn of warm?.turns ?? []) {
      expect(turn.usage.output).toEqual({ known: false, reason: expect.any(String) });
    }
    expect(warm).toEqual(await plain.readSession(summary?.id ?? ""));
  });
});

describe("PiAgentLogProvider with the session cache: equal to no cache", () => {
  const stems = readdirSync(generatedDir)
    .filter((name) => name.endsWith(".system-prompts.jsonl"))
    .map((name) => name.replace(/\.system-prompts\.jsonl$/, ""));

  function sidecarForGenerated(): string {
    const file = path.join(tempDir(), "system-prompts.jsonl");
    writeFileSync(file, stems.map((stem) => sidecarLinesFor(stem, path.join(generatedDir, `${stem}.jsonl`))).join(""));
    return file;
  }

  // Read in place: nothing writes, and values are frozen so a mutation throws.
  // The fixtures folder holds the generated sessions too (the listing walks subfolders).
  it.each([
    ["every pi fixture, no sidecar", () => ({ root: fixturesDir, sidecar: null })],
    ["the generated fixtures with their sidecar records", () => ({ root: generatedDir, sidecar: sidecarForGenerated() })],
  ] as const)("returns the same list, sessions, turns and prompts for %s, cold and warm", async (_label, setup) => {
    const { root, sidecar } = setup();
    const { cached, plain } = providers(root, piCache(), sidecar);
    const list = await plain.listSessions();
    expect(list.length).toBeGreaterThan(0);

    for (let pass = 0; pass < 2; pass += 1) {
      expect(await cached.listSessions()).toEqual(list);
      for (const { id } of list) {
        expect(await cached.readSession(id)).toEqual(await plain.readSession(id));
        expect(await cached.readTurnDetail(id, 0)).toEqual(await plain.readTurnDetail(id, 0));
        expect(await cached.readSystemPromptText(id)).toEqual(await plain.readSystemPromptText(id));
      }
    }
  });

  it("returns the same data within a tiny budget, and stays within it", async () => {
    const budget = { summaries: { maxEntries: 2, maxWeight: 2 }, details: { maxEntries: 1, maxWeight: 64 * 1024 } };
    const cache = piCache({ budget });
    const { cached, plain } = providers(copyFixtures(), cache);

    await expectSameAsUncached(cached, plain);
    await expectSameAsUncached(cached, plain);

    const stats = cache.inner.stats();
    expect(stats.summaries.entries).toBeLessThanOrEqual(2);
    expect(stats.details.entries).toBeLessThanOrEqual(1);
  });

  it("reads one session with no cache given, as before", async () => {
    const provider = new PiAgentLogProvider({ sessionsDirPath: fixturesDir });

    const session = await provider.readSession(computePiFileHash(path.join(fixturesDir, "normal-session.jsonl")));

    expect(session?.turnCount).toBe(2);
  });
});

describeLogProviderContract("PiAgentLogProvider with the session cache", {
  buildAvailableProvider: () => new PiAgentLogProvider({ sessionsDirPath: fixturesDir, sessionCache: piCache() }),
  knownSessionId: computePiFileHash(path.join(fixturesDir, "normal-session.jsonl")),
  unknownSessionId: "does-not-exist",
  buildUnavailableProvider: () => new PiAgentLogProvider({ sessionsDirPath: null, sessionCache: piCache() }),
  turnIndexWithRoundTrip: 0,
});
