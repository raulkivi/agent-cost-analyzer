// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import type { FileSessionCacheOptions } from "../data-sources/log-providers/session-cache/file-session-cache.js";
import { EXTENSION_SESSION_CACHE_BUDGET } from "../data-sources/log-providers/session-cache/session-cache-budgets.js";
import type { SessionCache } from "../data-sources/log-providers/session-cache/session-cache.js";
import type { ApiService } from "../services/api/api-service.js";
import { countingSessionCache, type CountingSessionCache } from "../test-support/counting-session-cache.js";
import { InMemoryAppSettingsStore } from "../test-support/in-memory-app-settings-store.js";
import { seedCopilotSessionStore, seedSubagentFixtureSession, writeUsageDebugLog } from "../test-support/copilot-session-store.js";
import { createExtensionApiService, type ExtensionApiServiceOptions } from "./create-extension-api-service.js";

// Task 6.2b, design §6: the extension's composition root caches the VS Code
// provider's classic sessions with the extension's budget (owner decision 2
// "meanwhile": 500 detail entries and 128 MiB), behind the same off switch
// as the standalone app. No VS Code and no wdio: the root is plain code.

const constructed = vi.hoisted(() => [] as { salt: string; budget: unknown }[]);
vi.mock("../data-sources/log-providers/session-cache/file-session-cache.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../data-sources/log-providers/session-cache/file-session-cache.js")>();
  class RecordingFileSessionCache extends actual.FileSessionCache {
    constructor(options: FileSessionCacheOptions) {
      super(options);
      constructed.push({ salt: options.salt, budget: options.budget });
    }
  }
  return { ...actual, FileSessionCache: RecordingFileSessionCache };
});

const fixturesRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../fixtures");
const RANGE = { since: "2026-01-01", until: "2026-12-01" };

let root: string;
beforeEach(() => {
  constructed.length = 0;
  root = mkdtempSync(path.join(tmpdir(), "extension-session-cache-"));
  const dbPath = path.join(root, "session-store.db");
  const debugLogsDir = path.join(root, "debug-logs");
  seedCopilotSessionStore(dbPath, "2026-09-01T10:00:00.000Z");
  writeUsageDebugLog(debugLogsDir);
  for (const name of readdirSync(path.join(fixturesRoot, "jsonl", "subagents"))) seedSubagentFixtureSession(dbPath, debugLogsDir, name);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

function extensionApi(options: Partial<ExtensionApiServiceOptions> = {}): ApiService {
  return createExtensionApiService({
    sessionStoreDbPath: path.join(root, "session-store.db"),
    debugLogsDirPaths: [path.join(root, "debug-logs")],
    agentTracesDbPath: null,
    agentHostUserDataDir: null,
    copilotHome: null,
    vscodeSettingsPath: null,
    appSettings: new InMemoryAppSettingsStore(),
    learnScriptsDir: path.join(fixturesRoot, "learn-scripts"),
    vendorProfilesDir: path.join(fixturesRoot, "vendor-profiles"),
    appVersion: "0.1.0-test",
    ...options,
  });
}

async function everyAnswer(api: ApiService) {
  const sessions = await api.listSessions();
  const details: Session[] = [];
  const audits: unknown[] = [];
  for (const { id } of sessions) {
    details.push(await api.getSession(id));
    audits.push(await api.getSessionAudit(id));
  }
  // The extension root has no injectable clock; only the stamp of when an answer was made may differ.
  return {
    sessions,
    details,
    audits,
    insights: { ...(await api.getInsights(RANGE)), generatedAt: "" },
    series: { ...(await api.getCostTimeSeries({ ...RANGE, bucket: "month" })), generatedAt: "" },
    rollup: await api.getAuditRollup(RANGE),
  };
}

describe("createExtensionApiService session cache", () => {
  it("caches the VS Code provider with the extension's budget by default", () => {
    vi.stubEnv("AGENT_COST_ANALYZER_SESSION_CACHE", "");

    extensionApi();

    expect(constructed).toEqual([{ salt: "vsc1", budget: EXTENSION_SESSION_CACHE_BUDGET }]);
    expect(EXTENSION_SESSION_CACHE_BUDGET.details).toEqual({ maxEntries: 500, maxWeight: 128 * 1024 * 1024 });
  });

  it("builds no cache when AGENT_COST_ANALYZER_SESSION_CACHE is off", () => {
    vi.stubEnv("AGENT_COST_ANALYZER_SESSION_CACHE", "off");

    extensionApi();

    expect(constructed).toEqual([]);
  });

  it("builds no cache when the composition option turns it off, and lets the option win over the environment", () => {
    extensionApi({ sessionCache: false });
    expect(constructed).toEqual([]);

    vi.stubEnv("AGENT_COST_ANALYZER_SESSION_CACHE", "off");
    extensionApi({ sessionCache: true });
    expect(constructed.map((entry) => entry.salt)).toEqual(["vsc1"]);
  });

  it("answers the same with the cache on, cold and warm, as with it off, and builds nothing when warm", async () => {
    const caches: CountingSessionCache[] = [];
    const sessionCacheFactory = (salt: string): SessionCache => {
      const cache = countingSessionCache({ salt });
      caches.push(cache);
      return cache;
    };
    const expected = await everyAnswer(extensionApi({ sessionCache: false }));
    const cached = extensionApi({ sessionCache: true, sessionCacheFactory });
    const builds = (): number => caches.reduce((sum, cache) => sum + cache.builds.length, 0);

    expect(await everyAnswer(cached)).toEqual(expected);
    const coldBuilds = builds();
    expect(coldBuilds).toBeGreaterThan(0);
    expect(await everyAnswer(cached)).toEqual(expected);
    expect(builds()).toBe(coldBuilds);
    expect(caches).toHaveLength(1);
  });
});
