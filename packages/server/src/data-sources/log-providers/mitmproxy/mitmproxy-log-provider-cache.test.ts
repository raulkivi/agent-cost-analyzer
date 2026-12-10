// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { cpSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { NoSessionCache, type SessionCache } from "../session-cache/session-cache.js";
import { describeLogProviderContract } from "../contract.js";
import { countingSessionCache, type CountingSessionCache } from "../../../test-support/counting-session-cache.js";
import { anthropicDecoder } from "./decoders/anthropic.js";
import { defaultMitmExchangeDecoders } from "./decoders/default-decoders.js";
import type { MitmExchangeDecoder } from "./decoders/decoder.js";
import { MitmproxyLogProvider, MITMPROXY_SESSION_CACHE_SALT } from "./mitmproxy-log-provider.js";
import { computeHarSessionId, computeSegmentSessionId } from "./session-id.js";

// Task 6.2b, design §8: the mitmproxy provider with the session cache on.
// Each "edit a log" case runs on a temporary copy; the cache's clock runs an
// hour ahead so the copies count as settled, except in case 6, which needs
// the real clock. mitmproxy declares no dependency; case 5 instead checks
// that the idle gap and the decoders are part of every version.

const fixturesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../fixtures/mitmproxy");
// A whole second, so utimes can restore it exactly.
const FIXED_MTIME_S = 1_790_000_000;
const MINUTE = 60_000;

const tempDirs: string[] = [];
const copyFixtures = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), "mitm-session-cache-"));
  tempDirs.push(dir);
  cpSync(fixturesDir, dir, { recursive: true });
  return dir;
};
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const mitmCache = (options: { now?: () => number; budget?: Parameters<typeof countingSessionCache>[0]["budget"] } = {}): CountingSessionCache =>
  countingSessionCache({ salt: MITMPROXY_SESSION_CACHE_SALT, ...options });

interface ProviderOptions {
  idleGapThresholdMs?: number;
  decoders?: MitmExchangeDecoder[];
}

function providers(root: string, cache: SessionCache = mitmCache(), options: ProviderOptions = {}) {
  const shared = { capturesDirPath: root, decoders: options.decoders ?? defaultMitmExchangeDecoders, ...(options.idleGapThresholdMs === undefined ? {} : { idleGapThresholdMs: options.idleGapThresholdMs }) };
  return {
    cached: new MitmproxyLogProvider({ ...shared, sessionCache: cache }),
    plain: new MitmproxyLogProvider({ ...shared, sessionCache: new NoSessionCache() }),
  };
}

async function sessionsOfFile(provider: MitmproxyLogProvider, filePath: string): Promise<Session[]> {
  const hash = computeHarSessionId(filePath);
  return (await provider.listSessions()).filter((session) => session.id.startsWith(`${hash}-`));
}

const turnOutputs = (session: Session | null): (number | null)[] =>
  session?.turns.map((turn) => (turn.usage.output.known ? turn.usage.output.value : null)) ?? [];

// The strongest freshness check: whatever was cached, every read equals a
// provider that reads every file again.
async function expectSameAsUncached(cached: MitmproxyLogProvider, plain: MitmproxyLogProvider): Promise<void> {
  const list = await plain.listSessions();
  expect(await cached.listSessions()).toEqual(list);
  for (const { id } of list) {
    expect(await cached.readSession(id)).toEqual(await plain.readSession(id));
    expect(await cached.readTurnDetail(id, 0)).toEqual(await plain.readTurnDetail(id, 0));
  }
}

function setFixedMtime(filePath: string): void {
  utimesSync(filePath, FIXED_MTIME_S, FIXED_MTIME_S);
}

interface Har {
  log: { entries: { startedDateTime: string }[] };
}

const readHar = (filePath: string): Har => JSON.parse(readFileSync(filePath, "utf8")) as Har;

describe("MitmproxyLogProvider with the session cache: edit a log, expect fresh data", () => {
  it("1. shows an exchange added to a warm capture in the list and the detail", async () => {
    const root = copyFixtures();
    const file = path.join(root, "anthropic-non-streamed.har");
    const cache = mitmCache();
    const { cached, plain } = providers(root, cache);
    const [before] = await sessionsOfFile(cached, file);
    await cached.readSession(before?.id ?? "");
    await sessionsOfFile(cached, file);
    await cached.readSession(before?.id ?? "");
    expect(before?.turnCount).toBe(1);
    expect([cache.count("summary", file), cache.count("detail", file)]).toEqual([1, 1]);

    const har = readHar(file);
    const [entry] = har.log.entries;
    har.log.entries.push({ ...structuredClone(entry), startedDateTime: "2026-08-01T12:01:00.000Z" } as Har["log"]["entries"][number]);
    writeFileSync(file, JSON.stringify(har));
    const [after] = await sessionsOfFile(cached, file);
    const detail = await cached.readSession(after?.id ?? "");

    expect(after?.turnCount).toBe(2);
    expect(turnOutputs(detail)).toEqual([42, 42]);
    expect(await cached.readSession(before?.id ?? "")).toBeNull();
    await expectSameAsUncached(cached, plain);
  });

  it("2. shows a same-size rewrite whose mtime was restored", async () => {
    const root = copyFixtures();
    const file = path.join(root, "anthropic-non-streamed.har");
    setFixedMtime(file);
    const { cached, plain } = providers(root);
    const [before] = await sessionsOfFile(cached, file);
    expect(turnOutputs(await cached.readSession(before?.id ?? ""))).toEqual([42]);

    const content = readFileSync(file, "utf8");
    const rewritten = content.replace('output_tokens\\":42', 'output_tokens\\":97');
    expect(rewritten).not.toBe(content);
    expect(rewritten.length).toBe(content.length);
    writeFileSync(file, rewritten);
    setFixedMtime(file);

    const [after] = await sessionsOfFile(cached, file);
    expect(after?.id).toBe(before?.id);
    expect(turnOutputs(await cached.readSession(before?.id ?? ""))).toEqual([97]);
    await expectSameAsUncached(cached, plain);
  });

  it("3. shows a capture replaced by a rename with the old mtime", async () => {
    const root = copyFixtures();
    const file = path.join(root, "anthropic-non-streamed.har");
    setFixedMtime(file);
    const { cached, plain } = providers(root);
    const [before] = await sessionsOfFile(cached, file);
    await cached.readSession(before?.id ?? "");

    const replacement = path.join(root, "anthropic-non-streamed.tmp");
    writeFileSync(replacement, readFileSync(file, "utf8").replace('output_tokens\\":42', 'output_tokens\\":97'));
    setFixedMtime(replacement);
    renameSync(replacement, file);

    expect((await sessionsOfFile(cached, file))[0]?.id).toBe(before?.id);
    expect(turnOutputs(await cached.readSession(before?.id ?? ""))).toEqual([97]);
    await expectSameAsUncached(cached, plain);
  });

  it("4. drops a deleted capture from the list, the index and the tiers", async () => {
    const root = copyFixtures();
    const file = path.join(root, "anthropic-non-streamed.har");
    const cache = mitmCache();
    const { cached, plain } = providers(root, cache);
    const [before] = await sessionsOfFile(cached, file);
    await cached.readSession(before?.id ?? "");
    const harCount = readdirSync(root).filter((name) => name.endsWith(".har")).length;
    expect(cache.inner.stats().summaries.entries).toBe(harCount);

    rmSync(file);
    const list = await cached.listSessions();

    expect(list.map((session) => session.id)).not.toContain(before?.id);
    expect(await cached.readSession(before?.id ?? "")).toBeNull();
    expect(cache.inner.stats().summaries.entries).toBe(harCount - 1);
    expect(cache.inner.stats().details.entries).toBe(0);
    await expectSameAsUncached(cached, plain);
  });

  it("5. never serves sessions cut with another idle gap or decoder set, even from one shared cache", async () => {
    const root = copyFixtures();
    const file = path.join(root, "idle-gap-split.har");
    const cache = mitmCache();
    const settings: [string, ProviderOptions, number][] = [
      ["the default 30 minutes", {}, 2],
      ["1 minute", { idleGapThresholdMs: MINUTE }, 3],
      ["3 hours", { idleGapThresholdMs: 180 * MINUTE }, 1],
      ["the default gap, Anthropic only", { decoders: [anthropicDecoder] }, 2],
    ];

    for (const [index, [, options, segments]] of settings.entries()) {
      const { cached, plain } = providers(root, cache, options);
      for (let pass = 0; pass < 2; pass += 1) {
        expect(await sessionsOfFile(cached, file)).toHaveLength(segments);
        await expectSameAsUncached(cached, plain);
      }
      // One build per setting: the second pass is served from the tiers.
      expect(cache.count("summary", file)).toBe(index + 1);
    }

    // Back to the first setting: an entry holds one version per file, so it builds again.
    const { cached } = providers(root, cache);
    expect(await sessionsOfFile(cached, file)).toHaveLength(2);
    expect(cache.count("summary", file)).toBe(settings.length + 1);
  });

  it("6. builds a capture changed within the settle window on every call", async () => {
    const root = copyFixtures();
    const cache = mitmCache({ now: Date.now });
    const { cached } = providers(root, cache);
    const harCount = readdirSync(root).filter((name) => name.endsWith(".har")).length;

    const [first] = await cached.listSessions();
    await cached.listSessions();
    await cached.readSession(first?.id ?? "");
    await cached.readSession(first?.id ?? "");

    expect(cache.count("summary")).toBe(2 * harCount);
    expect(cache.count("detail")).toBe(2);
    expect(cache.inner.stats().summaries.entries).toBe(0);
  });
});

describe("MitmproxyLogProvider with the session cache: many sessions per capture", () => {
  it("keeps each idle-gap segment apart, and resolves a segment index as the provider without a cache does", async () => {
    const root = copyFixtures();
    const file = path.join(root, "idle-gap-split.har");
    const cache = mitmCache();
    const { cached, plain } = providers(root, cache);
    const segments = await sessionsOfFile(cached, file);
    expect(segments).toHaveLength(2);
    for (const { id } of segments) expect((await cached.readSession(id))?.id).toBe(id);
    expect([cache.count("summary", file), cache.count("detail", file)]).toEqual([1, 1]);

    const hash = computeHarSessionId(file);
    for (const id of [`${hash}-01`, `${hash}-2`, `${hash}-x`, "does-not-exist"]) {
      expect(await cached.readSession(id)).toEqual(await plain.readSession(id));
      expect(await cached.readTurnDetail(id, 0)).toEqual(await plain.readTurnDetail(id, 0));
    }
  });
});

describe("MitmproxyLogProvider with the session cache: reuse", () => {
  it("builds each capture once for two consecutive lists and for two concurrent ones", async () => {
    const root = copyFixtures();
    const cache = mitmCache();
    const { cached } = providers(root, cache);
    const harCount = readdirSync(root).filter((name) => name.endsWith(".har")).length;

    const [a, b] = await Promise.all([cached.listSessions(), cached.listSessions()]);
    const c = await cached.listSessions();

    expect(cache.count("summary")).toBe(harCount);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });

  it("builds a capture's detail once for concurrent reads of its segments", async () => {
    const root = copyFixtures();
    const cache = mitmCache();
    const { cached } = providers(root, cache);
    const segments = await sessionsOfFile(cached, path.join(root, "idle-gap-split.har"));

    const read = await Promise.all(segments.map(({ id }) => cached.readSession(id)));

    expect(cache.count("detail")).toBe(1);
    expect(read.map((session) => session?.id)).toEqual(segments.map(({ id }) => id));
  });

  it("keeps unavailable usage unavailable, never 0, through a warm read", async () => {
    const root = copyFixtures();
    const { cached, plain } = providers(root);
    const id = computeSegmentSessionId(path.join(root, "unknown-vendor.har"), 0);

    await cached.listSessions();
    await cached.readSession(id);
    const warm = await cached.readSession(id);

    expect(warm?.usageDataAvailable).toBe(false);
    expect(warm?.turns.length).toBeGreaterThan(0);
    for (const turn of warm?.turns ?? []) {
      expect(turn.usage.output).toEqual({ known: false, reason: expect.any(String) });
    }
    expect(warm).toEqual(await plain.readSession(id));
  });
});

describe("MitmproxyLogProvider with the session cache: equal to no cache", () => {
  // Read in place: nothing writes, and values are frozen so a mutation throws.
  it.each([
    ["the default decoders and gap", {}],
    ["no decoders", { decoders: [] }],
    ["a 1 minute gap", { idleGapThresholdMs: MINUTE }],
  ] as [string, ProviderOptions][])("returns the same list, sessions and turns for every capture with %s, cold and warm", async (_label, options) => {
    const { cached, plain } = providers(fixturesDir, mitmCache(), options);
    const list = await plain.listSessions();
    expect(list.length).toBeGreaterThanOrEqual(9);

    for (let pass = 0; pass < 2; pass += 1) {
      expect(await cached.listSessions()).toEqual(list);
      for (const { id, turnCount } of list) {
        expect(await cached.readSession(id)).toEqual(await plain.readSession(id));
        for (let turn = 0; turn <= turnCount; turn += 1) {
          expect(await cached.readTurnDetail(id, turn)).toEqual(await plain.readTurnDetail(id, turn));
        }
      }
    }
  });

  it("returns the same data within a tiny budget, and stays within it", async () => {
    const budget = { summaries: { maxEntries: 2, maxWeight: 2 }, details: { maxEntries: 1, maxWeight: 64 * 1024 } };
    const cache = mitmCache({ budget });
    const { cached, plain } = providers(copyFixtures(), cache);

    await expectSameAsUncached(cached, plain);
    await expectSameAsUncached(cached, plain);

    const stats = cache.inner.stats();
    expect(stats.summaries.entries).toBeLessThanOrEqual(2);
    expect(stats.details.entries).toBeLessThanOrEqual(1);
  });

  it("reads one capture with no cache given, as before", async () => {
    const provider = new MitmproxyLogProvider({ capturesDirPath: fixturesDir, decoders: defaultMitmExchangeDecoders });

    const session = await provider.readSession(computeSegmentSessionId(path.join(fixturesDir, "anthropic-non-streamed.har"), 0));

    expect(turnOutputs(session)).toEqual([42]);
  });
});

describeLogProviderContract("MitmproxyLogProvider with the session cache", {
  buildAvailableProvider: () =>
    new MitmproxyLogProvider({ capturesDirPath: fixturesDir, decoders: defaultMitmExchangeDecoders, sessionCache: mitmCache() }),
  knownSessionId: computeSegmentSessionId(path.join(fixturesDir, "anthropic-non-streamed.har"), 0),
  unknownSessionId: "does-not-exist",
  buildUnavailableProvider: () => new MitmproxyLogProvider({ capturesDirPath: null, sessionCache: mitmCache() }),
  turnIndexWithRoundTrip: 0,
});
