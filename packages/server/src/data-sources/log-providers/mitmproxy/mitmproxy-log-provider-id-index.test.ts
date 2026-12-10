// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { statFileStamp } from "../session-cache/file-session-cache.js";
import { NoSessionCache } from "../session-cache/session-cache.js";
import { countingSessionCache } from "../../../test-support/counting-session-cache.js";
import { defaultMitmExchangeDecoders } from "./decoders/default-decoders.js";
import { MitmproxyLogProvider, MITMPROXY_SESSION_CACHE_SALT } from "./mitmproxy-log-provider.js";

// Task 6.2b, design §8 "Id index": before the index, every mitmproxy
// readSession listed and hashed the capture files until one matched.
const counts = vi.hoisted(() => ({ scans: 0, hashes: 0, reads: 0, failNextRead: false }));
vi.mock("./session-id.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./session-id.js")>();
  return {
    ...actual,
    indexHarFileHashes: (files: readonly string[]) => {
      counts.scans += 1;
      return actual.indexHarFileHashes(files);
    },
    computeHarSessionId: (file: string) => {
      counts.hashes += 1;
      return actual.computeHarSessionId(file);
    },
  };
});
vi.mock("./har.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./har.js")>();
  return {
    ...actual,
    readHarFile: (file: string) => {
      counts.reads += 1;
      if (counts.failNextRead) {
        counts.failNextRead = false;
        throw new Error("transient read failure");
      }
      return actual.readHarFile(file);
    },
  };
});

const fixturesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../fixtures/mitmproxy");

const tempDirs: string[] = [];
beforeEach(() => {
  Object.assign(counts, { scans: 0, hashes: 0, reads: 0, failNextRead: false });
});
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function copyFixtures(): string {
  const root = mkdtempSync(path.join(tmpdir(), "mitm-id-index-"));
  tempDirs.push(root);
  cpSync(fixturesDir, root, { recursive: true });
  return root;
}

function providerWithStatCount(root: string) {
  const stats: string[] = [];
  const cache = countingSessionCache({
    salt: MITMPROXY_SESSION_CACHE_SALT,
    stat: (filePath) => {
      stats.push(filePath);
      return statFileStamp(filePath);
    },
  });
  const provider = new MitmproxyLogProvider({ capturesDirPath: root, decoders: defaultMitmExchangeDecoders, sessionCache: cache });
  return { provider, stats, cache };
}

describe("MitmproxyLogProvider id index", () => {
  it("reads a listed session by stating only its capture, with no scan, no hash and no read", async () => {
    const { provider, stats } = providerWithStatCount(copyFixtures());
    const ids = (await provider.listSessions()).map((session) => session.id);
    for (const id of ids) expect((await provider.readSession(id))?.id).toBe(id);

    stats.length = 0;
    Object.assign(counts, { scans: 0, hashes: 0, reads: 0 });
    for (const id of ids) expect((await provider.readSession(id))?.id).toBe(id);

    expect(counts.scans).toBe(0);
    expect(counts.hashes).toBe(0);
    expect(counts.reads).toBe(0);
    expect(stats).toHaveLength(ids.length);
  });

  it("scans once for an id it does not know, and returns null", async () => {
    const { provider } = providerWithStatCount(copyFixtures());
    await provider.listSessions();

    expect(await provider.readSession("0000000000000000-0")).toBeNull();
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

  it("resolves the turn reader from the index, checking the one capture's hash", async () => {
    const { provider } = providerWithStatCount(copyFixtures());
    const [first] = await provider.listSessions();
    counts.hashes = 0;

    await provider.readTurnDetail(first?.id ?? "", 0);

    expect(counts.scans).toBe(0);
    expect(counts.hashes).toBe(1);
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
    const provider = new MitmproxyLogProvider({ capturesDirPath: copyFixtures(), sessionCache: new NoSessionCache() });
    const [first] = await provider.listSessions();

    await provider.readSession(first?.id ?? "");
    await provider.readSession(first?.id ?? "");

    expect(counts.scans).toBe(2);
  });
});
