// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { appendFileSync, copyFileSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { NoSessionCache, type SessionCache } from "../session-cache/session-cache.js";
import { describeLogProviderContract } from "../contract.js";
import { countingSessionCache, type CountingSessionCache } from "../../../test-support/counting-session-cache.js";
import {
  seedCopilotSessionStore,
  seedSubagentAuditFixtureSession,
  seedSubagentFixtureSession,
  USAGE_SESSION_ID,
  writeUsageDebugLog,
} from "../../../test-support/copilot-session-store.js";
import { VscodeLogProvider, VSCODE_SESSION_CACHE_SALT } from "./vscode-log-provider.js";

// Task 6.2b, design §8: the VS Code provider's classic store with the session
// cache on. A classic session is composed from the store's rows (SQLite), its
// debug log folder (main.jsonl, subagent logs, prompt artifacts) and, for the
// detail, agent-traces.db. Each "edit a log" case runs on a temporary store;
// the cache's clock runs an hour ahead so the files count as settled, except
// in case 6, which needs the real clock.

const fixturesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../fixtures/jsonl");
const FIXED_MTIME_S = 1_790_000_000;
const STARTED_AT = "2026-09-20T10:00:00.000Z";
const NO_LOG_SESSION_ID = "no-debug-log";

const AGENT_TRACES_SCHEMA = `
  CREATE TABLE spans (
    span_id TEXT PRIMARY KEY, trace_id TEXT NOT NULL, parent_span_id TEXT,
    name TEXT NOT NULL, start_time_ms INTEGER NOT NULL, end_time_ms INTEGER NOT NULL,
    status_code INTEGER NOT NULL DEFAULT 0, status_message TEXT,
    operation_name TEXT, provider_name TEXT, agent_name TEXT, conversation_id TEXT,
    request_model TEXT, response_model TEXT,
    input_tokens INTEGER, output_tokens INTEGER, cached_tokens INTEGER, reasoning_tokens INTEGER,
    tool_name TEXT, tool_call_id TEXT, tool_type TEXT,
    chat_session_id TEXT, turn_index INTEGER, ttft_ms REAL
  );
  CREATE TABLE span_attributes (
    span_id TEXT NOT NULL REFERENCES spans(span_id) ON DELETE CASCADE,
    key TEXT NOT NULL, value TEXT, PRIMARY KEY (span_id, key)
  );
`;

const tempDirs: string[] = [];
const tempDir = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "vscode-session-cache-"));
  tempDirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

interface Store {
  dbPath: string;
  debugLogsDir: string;
  agentTracesDbPath: string;
  usageDir: string;
}

// The real usage log (with its prompt artifacts), every subagent case, a
// session with no debug log, and an agent-traces.db that joins the usage log.
function seedStore(): Store {
  const root = tempDir();
  const store: Store = {
    dbPath: path.join(root, "session-store.db"),
    debugLogsDir: path.join(root, "debug-logs"),
    agentTracesDbPath: path.join(root, "agent-traces.db"),
    usageDir: path.join(root, "debug-logs", USAGE_SESSION_ID),
  };
  seedCopilotSessionStore(store.dbPath, "2026-09-01T10:00:00.000Z");
  writeUsageDebugLog(store.debugLogsDir);
  for (const artifact of ["system_prompt_0.json", "tools_0.json"]) copyFileSync(path.join(fixturesDir, artifact), path.join(store.usageDir, artifact));
  for (const name of readdirSync(path.join(fixturesDir, "subagents"))) seedSubagentFixtureSession(store.dbPath, store.debugLogsDir, name, STARTED_AT);
  const db = new DatabaseSync(store.dbPath);
  db.prepare(
    "INSERT INTO sessions (id, cwd, repository, branch, host_type, summary, agent_name, agent_description, created_at, updated_at) VALUES (?, '/repo', 'org/repo', 'main', 'vscode', 'No log', 'GitHub Copilot Chat', 'chat', ?, ?)",
  ).run(NO_LOG_SESSION_ID, STARTED_AT, STARTED_AT);
  db.prepare("INSERT INTO turns (session_id, turn_index, user_message, assistant_response, timestamp) VALUES (?, 0, 'hi', 'ok', ?)").run(NO_LOG_SESSION_ID, STARTED_AT);
  db.close();
  writeAgentTraces(store.agentTracesDbPath, 1000);
  return store;
}

function seedAuditStore(): Store {
  const store = seedStore();
  for (const name of readdirSync(path.join(fixturesDir, "subagent-audit"))) {
    if (!name.endsWith(".md")) seedSubagentAuditFixtureSession(store.dbPath, store.debugLogsDir, name, STARTED_AT, `audit-${name}`);
  }
  return store;
}

function writeAgentTraces(dbPath: string, cacheWrite: number): void {
  rmSync(dbPath, { force: true });
  const db = new DatabaseSync(dbPath);
  db.exec(AGENT_TRACES_SCHEMA);
  db.prepare("INSERT INTO spans (span_id, trace_id, name, start_time_ms, end_time_ms, operation_name, reasoning_tokens) VALUES ('s1', 't1', 'chat', 0, 1, 'chat', 7)").run();
  db.prepare("INSERT INTO span_attributes (span_id, key, value) VALUES ('s1', 'gen_ai.response.id', 'redacted-response-id')").run();
  db.prepare("INSERT INTO span_attributes (span_id, key, value) VALUES ('s1', 'gen_ai.usage.cache_creation.input_tokens', ?)").run(String(cacheWrite));
  db.close();
}

const vscodeCache = (options: { now?: () => number; budget?: Parameters<typeof countingSessionCache>[0]["budget"] } = {}): CountingSessionCache =>
  countingSessionCache({ salt: VSCODE_SESSION_CACHE_SALT, ...options });

function providers(store: Store, cache: SessionCache = vscodeCache()) {
  const shared = { sessionStoreDbPath: store.dbPath, debugLogsDirPaths: [store.debugLogsDir], agentTracesDbPath: store.agentTracesDbPath };
  return {
    cached: new VscodeLogProvider({ ...shared, sessionCache: cache }),
    plain: new VscodeLogProvider({ ...shared, sessionCache: new NoSessionCache() }),
  };
}

const mainOf = (store: Store, sessionId: string): string => path.join(store.debugLogsDir, sessionId, "main.jsonl");

async function summaryOf(provider: VscodeLogProvider, sessionId: string): Promise<Session | undefined> {
  return (await provider.listSessions()).find((session) => session.id === sessionId);
}

// The strongest freshness check: whatever was cached, every read equals a
// provider that reads every store and file again.
async function expectSameAsUncached(cached: VscodeLogProvider, plain: VscodeLogProvider, turnDetail = false): Promise<void> {
  const list = await plain.listSessions();
  expect(await cached.listSessions()).toEqual(list);
  for (const { id, turnCount } of list) {
    expect(await cached.readSession(id)).toEqual(await plain.readSession(id));
    expect(await cached.readRequestTrace(id)).toEqual(await plain.readRequestTrace(id));
    expect(await cached.lookupSystemPromptText(id)).toEqual(await plain.lookupSystemPromptText(id));
    if (!turnDetail) continue;
    expect(await cached.readCacheBreakTrace(id)).toEqual(await plain.readCacheBreakTrace(id));
    for (let turn = 0; turn <= turnCount; turn += 1) {
      expect(await cached.readTurnDetail(id, turn)).toEqual(await plain.readTurnDetail(id, turn));
    }
  }
}

function setFixedMtime(filePath: string): void {
  utimesSync(filePath, FIXED_MTIME_S, FIXED_MTIME_S);
}

describe("VscodeLogProvider with the session cache: edit a log, expect fresh data", () => {
  it("1. shows usage appended to a warm session's debug log in the list and the detail", async () => {
    const store = seedStore();
    const file = mainOf(store, USAGE_SESSION_ID);
    const lines = readFileSync(file, "utf8").split("\n").filter((line) => line !== "");
    writeFileSync(file, `${lines.slice(0, 12).join("\n")}\n`);
    const cache = vscodeCache();
    const { cached, plain } = providers(store, cache);
    const before = await summaryOf(cached, USAGE_SESSION_ID);
    const beforeDetail = await cached.readSession(USAGE_SESSION_ID);
    await summaryOf(cached, USAGE_SESSION_ID);
    await cached.readSession(USAGE_SESSION_ID);
    expect([cache.count("summary", file), cache.count("detail", file)]).toEqual([1, 1]);

    appendFileSync(file, `${lines.slice(12).join("\n")}\n`);
    const after = await summaryOf(cached, USAGE_SESSION_ID);

    expect(after?.costAiCredits).not.toEqual(before?.costAiCredits);
    expect(await cached.readSession(USAGE_SESSION_ID)).not.toEqual(beforeDetail);
    await expectSameAsUncached(cached, plain);
  });

  it("2. shows a same-size rewrite whose mtime was restored", async () => {
    const store = seedStore();
    const file = mainOf(store, USAGE_SESSION_ID);
    setFixedMtime(file);
    const { cached, plain } = providers(store);
    const before = await summaryOf(cached, USAGE_SESSION_ID);
    await cached.readSession(USAGE_SESSION_ID);

    const content = readFileSync(file, "utf8");
    const rewritten = content.replace('"copilotUsageNanoAiu": 4543550000', '"copilotUsageNanoAiu": 9543550000');
    expect(rewritten).not.toBe(content);
    expect(rewritten.length).toBe(content.length);
    writeFileSync(file, rewritten);
    setFixedMtime(file);

    expect((await summaryOf(cached, USAGE_SESSION_ID))?.costAiCredits).not.toEqual(before?.costAiCredits);
    await expectSameAsUncached(cached, plain);
  });

  it("3. shows a debug log replaced by a rename with the old mtime", async () => {
    const store = seedStore();
    const file = mainOf(store, USAGE_SESSION_ID);
    setFixedMtime(file);
    const { cached, plain } = providers(store);
    const before = await summaryOf(cached, USAGE_SESSION_ID);
    await cached.readSession(USAGE_SESSION_ID);

    const replacement = path.join(store.debugLogsDir, "main.tmp");
    writeFileSync(replacement, readFileSync(file, "utf8").replace('"copilotUsageNanoAiu": 4543550000', '"copilotUsageNanoAiu": 9543550000'));
    setFixedMtime(replacement);
    renameSync(replacement, file);

    expect((await summaryOf(cached, USAGE_SESSION_ID))?.costAiCredits).not.toEqual(before?.costAiCredits);
    await expectSameAsUncached(cached, plain);
  });

  it("4. drops a deleted debug log from the tiers, and a deleted session from the list", async () => {
    const store = seedStore();
    const file = mainOf(store, USAGE_SESSION_ID);
    const cache = vscodeCache();
    const { cached, plain } = providers(store, cache);
    const listed = await cached.listSessions();
    await cached.readSession(USAGE_SESSION_ID);
    const withLogs = listed.length - 1;
    expect(cache.inner.stats().summaries.entries).toBe(withLogs);
    expect(cache.inner.stats().details.entries).toBe(1);

    rmSync(file);
    const after = await summaryOf(cached, USAGE_SESSION_ID);
    expect(after?.usageDataAvailable).toBe(false);
    expect(cache.inner.stats().summaries.entries).toBe(withLogs - 1);
    expect(cache.inner.stats().details.entries).toBe(0);
    await expectSameAsUncached(cached, plain);

    const db = new DatabaseSync(store.dbPath);
    db.prepare("DELETE FROM sessions WHERE id = ?").run("run-and-search");
    db.close();
    expect((await cached.listSessions()).map((session) => session.id)).not.toContain("run-and-search");
    expect(await cached.readSession("run-and-search")).toBeNull();
    await expectSameAsUncached(cached, plain);
  });

  it("5a. builds again when a subagent log is touched, rewritten at the same size or added", async () => {
    const store = seedStore();
    const folder = path.join(store.debugLogsDir, "run-and-search");
    const transcript = path.join(folder, "runSubagent-Explore-call_fixturerun1.jsonl");
    const file = mainOf(store, "run-and-search");
    setFixedMtime(transcript);
    const cache = vscodeCache();
    const { cached, plain } = providers(store, cache);
    const before = await summaryOf(cached, "run-and-search");
    await cached.readSession("run-and-search");
    expect([cache.count("summary", file), cache.count("detail", file)]).toEqual([1, 1]);

    utimesSync(transcript, FIXED_MTIME_S + 10, FIXED_MTIME_S + 10);
    await summaryOf(cached, "run-and-search");
    await cached.readSession("run-and-search");
    expect([cache.count("summary", file), cache.count("detail", file)]).toEqual([2, 2]);

    const content = readFileSync(transcript, "utf8");
    const rewritten = content.replace(/"copilotUsageNanoAiu":\s*(\d)/, (match, digit: string) => match.replace(digit, digit === "9" ? "8" : "9"));
    expect(rewritten).not.toBe(content);
    writeFileSync(transcript, rewritten);
    utimesSync(transcript, FIXED_MTIME_S + 10, FIXED_MTIME_S + 10);
    expect((await summaryOf(cached, "run-and-search"))?.costAiCredits).not.toEqual(before?.costAiCredits);
    await expectSameAsUncached(cached, plain);

    const builds = cache.count("summary", file);
    writeFileSync(path.join(folder, "runSubagent-Explore-call_fixturerun2.jsonl"), content);
    await summaryOf(cached, "run-and-search");
    expect(cache.count("summary", file)).toBe(builds + 1);
    await expectSameAsUncached(cached, plain);
  });

  it("5b. builds the detail again when a prompt artifact or agent-traces.db changes, and not the summary", async () => {
    const store = seedStore();
    const file = mainOf(store, USAGE_SESSION_ID);
    const cache = vscodeCache();
    const { cached, plain } = providers(store, cache);
    await cached.listSessions();
    const before = await cached.readSession(USAGE_SESSION_ID);

    const artifact = path.join(store.usageDir, "system_prompt_0.json");
    const outer = JSON.parse(readFileSync(artifact, "utf8")) as { content: string };
    const inner = JSON.parse(outer.content) as { type: string; content: string }[];
    writeFileSync(artifact, JSON.stringify({ content: JSON.stringify(inner.map((part) => ({ ...part, content: `${part.content} And more.` }))) }));
    await cached.listSessions();
    const afterArtifact = await cached.readSession(USAGE_SESSION_ID);
    expect(afterArtifact?.systemPrompt).not.toEqual(before?.systemPrompt);
    expect([cache.count("summary", file), cache.count("detail", file)]).toEqual([1, 2]);

    writeAgentTraces(store.agentTracesDbPath, 2000);
    await cached.listSessions();
    expect(await cached.readSession(USAGE_SESSION_ID)).not.toEqual(afterArtifact);
    expect([cache.count("summary", file), cache.count("detail", file)]).toEqual([1, 3]);
    await expectSameAsUncached(cached, plain);
  });

  it("5c. builds again when the session's store rows change, with no file changed", async () => {
    const store = seedStore();
    const file = mainOf(store, "run-and-search");
    const cache = vscodeCache();
    const { cached, plain } = providers(store, cache);
    await cached.listSessions();
    await cached.readSession("run-and-search");

    const db = new DatabaseSync(store.dbPath);
    db.prepare("UPDATE sessions SET summary = 'Renamed' WHERE id = ?").run("run-and-search");
    db.prepare("UPDATE turns SET assistant_response = 'changed' WHERE session_id = ? AND turn_index = 0").run("run-and-search");
    db.close();

    expect((await summaryOf(cached, "run-and-search"))?.title).toBe("Renamed");
    expect((await cached.readSession("run-and-search"))?.turns[0]?.assistantResponse).toBe("changed");
    expect([cache.count("summary", file), cache.count("detail", file)]).toEqual([2, 2]);
    await expectSameAsUncached(cached, plain);
  });

  it("6. builds a debug log changed within the settle window on every call", async () => {
    const store = seedStore();
    const cache = vscodeCache({ now: Date.now });
    const { cached } = providers(store, cache);

    const listed = await cached.listSessions();
    await cached.listSessions();
    await cached.readSession(USAGE_SESSION_ID);
    await cached.readSession(USAGE_SESSION_ID);

    expect(cache.count("summary")).toBe(2 * (listed.length - 1));
    expect(cache.count("detail")).toBe(2);
    expect(cache.inner.stats().summaries.entries).toBe(0);
  });
});

describe("VscodeLogProvider with the session cache: reuse", () => {
  it("builds each debug log once for two consecutive lists and for two concurrent ones", async () => {
    const store = seedStore();
    const cache = vscodeCache();
    const { cached } = providers(store, cache);

    const [a, b] = await Promise.all([cached.listSessions(), cached.listSessions()]);
    const c = await cached.listSessions();

    expect(cache.count("summary")).toBe(a.length - 1);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });

  it("builds a session's detail once for two concurrent reads", async () => {
    const store = seedStore();
    const cache = vscodeCache();
    const { cached } = providers(store, cache);

    const [x, y] = await Promise.all([cached.readSession(USAGE_SESSION_ID), cached.readSession(USAGE_SESSION_ID)]);

    expect(cache.count("detail")).toBe(1);
    expect(y).toEqual(x);
  });

  it("keeps unknown AI Credits unknown, never 0, through a warm read", async () => {
    const store = seedStore();
    const { cached, plain } = providers(store);
    const summary = await summaryOf(cached, "request-without-credits");

    await cached.readSession("request-without-credits");
    const warm = await cached.readSession("request-without-credits");

    expect(summary?.costAiCredits.known).toBe(false);
    expect(warm?.costAiCredits.known).toBe(false);
    expect(warm).toEqual(await plain.readSession("request-without-credits"));
    expect(await summaryOf(cached, "request-without-credits")).toEqual(await summaryOf(plain, "request-without-credits"));
  });
});

describe("VscodeLogProvider with the session cache: equal to no cache", () => {
  // Values are frozen so a mutation throws; turn detail, traces and prompts too.
  it.each([
    ["the usage log, every subagent case and a session with no log", seedStore],
    ["every subagent audit case", seedAuditStore],
  ] as const)("returns the same answers for %s, cold and warm", async (_label, seed) => {
    const { cached, plain } = providers(seed());

    await expectSameAsUncached(cached, plain, true);
    await expectSameAsUncached(cached, plain, true);
  });

  it("returns the same data within a tiny budget, and stays within it", async () => {
    const budget = { summaries: { maxEntries: 2, maxWeight: 2 }, details: { maxEntries: 1, maxWeight: 1024 * 1024 } };
    const cache = vscodeCache({ budget });
    const { cached, plain } = providers(seedStore(), cache);

    await expectSameAsUncached(cached, plain);
    await expectSameAsUncached(cached, plain);

    const stats = cache.inner.stats();
    expect(stats.summaries.entries).toBeLessThanOrEqual(2);
    expect(stats.details.entries).toBeLessThanOrEqual(1);
  });
});

// A fresh store per test: the stores are removed after each one.
describeLogProviderContract("VscodeLogProvider with the session cache", {
  buildAvailableProvider: () => providers(seedStore()).cached,
  knownSessionId: USAGE_SESSION_ID,
  unknownSessionId: "does-not-exist",
  buildUnavailableProvider: () => new VscodeLogProvider({ sessionStoreDbPath: null, debugLogsDirPaths: [], agentTracesDbPath: null, sessionCache: vscodeCache() }),
  turnIndexWithRoundTrip: 0,
});
