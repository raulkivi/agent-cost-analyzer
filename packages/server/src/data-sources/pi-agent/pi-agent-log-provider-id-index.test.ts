// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { copyFileSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { statFileStamp } from "../log-providers/session-cache/file-session-cache.js";
import { NoSessionCache } from "../log-providers/session-cache/session-cache.js";
import { countingSessionCache } from "../../test-support/counting-session-cache.js";
import { PiAgentLogProvider, PI_SESSION_CACHE_SALT } from "./pi-agent-log-provider.js";

// Task 6.2b, design §8 "Id index": before the index, every pi readSession
// listed and hashed the session files until one matched.
const counts = vi.hoisted(() => ({ scans: 0, hashes: 0, reads: 0, failNextRead: false }));
vi.mock("./session-id.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./session-id.js")>();
  return {
    ...actual,
    indexPiSessionFileHashes: (files: readonly string[]) => {
      counts.scans += 1;
      return actual.indexPiSessionFileHashes(files);
    },
    computePiFileHash: (file: string) => {
      counts.hashes += 1;
      return actual.computePiFileHash(file);
    },
  };
});
vi.mock("./pi-jsonl-reader.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./pi-jsonl-reader.js")>();
  return {
    ...actual,
    readPiSessionFile: (file: string) => {
      counts.reads += 1;
      if (counts.failNextRead) {
        counts.failNextRead = false;
        return Promise.reject(new Error("transient read failure"));
      }
      return actual.readPiSessionFile(file);
    },
  };
});

const fixturesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../fixtures/pi-agent");

const tempDirs: string[] = [];
beforeEach(() => {
  Object.assign(counts, { scans: 0, hashes: 0, reads: 0, failNextRead: false });
});
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function copyFixtures(): string {
  const root = mkdtempSync(path.join(tmpdir(), "pi-id-index-"));
  tempDirs.push(root);
  for (const name of readdirSync(fixturesDir)) {
    if (name.endsWith(".jsonl")) copyFileSync(path.join(fixturesDir, name), path.join(root, name));
  }
  return root;
}

function providerWithStatCount(root: string, systemPromptLogPath: string | null = null) {
  const stats: string[] = [];
  const cache = countingSessionCache({
    salt: PI_SESSION_CACHE_SALT,
    stat: (filePath) => {
      stats.push(filePath);
      return statFileStamp(filePath);
    },
  });
  return { provider: new PiAgentLogProvider({ sessionsDirPath: root, systemPromptLogPath, sessionCache: cache }), stats, cache };
}

describe("PiAgentLogProvider id index", () => {
  it("reads a listed session by stating only its file and the sidecar, with no scan and no hash", async () => {
    const root = copyFixtures();
    const sidecar = path.join(root, "sidecar.log");
    writeFileSync(sidecar, "");
    const { provider, stats } = providerWithStatCount(root, sidecar);
    const ids = (await provider.listSessions()).map((session) => session.id);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect((await provider.readSession(id))?.id).toBe(id);

    stats.length = 0;
    counts.hashes = 0;
    counts.scans = 0;
    counts.reads = 0;
    for (const id of ids) expect((await provider.readSession(id))?.id).toBe(id);

    expect(counts.scans).toBe(0);
    expect(counts.hashes).toBe(0);
    expect(counts.reads).toBe(0);
    expect(stats).toHaveLength(2 * ids.length);
  });

  it("scans once for an id it does not know, and returns null", async () => {
    const { provider } = providerWithStatCount(copyFixtures());
    await provider.listSessions();

    expect(await provider.readSession("0000000000000000")).toBeNull();
    expect(counts.scans).toBe(1);
  });

  it("finds ids with one scan before any listing, then from the index", async () => {
    const root = copyFixtures();
    const { provider: lister } = providerWithStatCount(root);
    const ids = (await lister.listSessions()).map((session) => session.id);
    const { provider } = providerWithStatCount(root);
    counts.scans = 0;

    for (const id of ids) expect((await provider.readSession(id))?.id).toBe(id);

    expect(counts.scans).toBe(1);
  });

  it("resolves the turn and prompt readers from the index, checking the one file's hash", async () => {
    const { provider } = providerWithStatCount(copyFixtures());
    const [first] = await provider.listSessions();
    counts.hashes = 0;

    await provider.readTurnDetail(first?.id ?? "", 0);
    await provider.readSystemPromptText(first?.id ?? "");

    expect(counts.scans).toBe(0);
    expect(counts.hashes).toBe(2);
  });

  it("does not keep a failed build: the next read builds again and succeeds", async () => {
    const { provider, cache } = providerWithStatCount(copyFixtures());
    const [first] = await provider.listSessions();

    counts.failNextRead = true;
    await expect(provider.readSession(first?.id ?? "")).rejects.toThrow("transient read failure");
    const retried = await provider.readSession(first?.id ?? "");

    expect(retried?.id).toBe(first?.id);
    expect(cache.count("detail")).toBe(2);
  });

  it("scans on every read with the cache off, as before the index", async () => {
    const provider = new PiAgentLogProvider({ sessionsDirPath: copyFixtures(), sessionCache: new NoSessionCache() });
    const [first] = await provider.listSessions();

    await provider.readSession(first?.id ?? "");
    await provider.readSession(first?.id ?? "");

    expect(counts.scans).toBe(2);
  });
});
