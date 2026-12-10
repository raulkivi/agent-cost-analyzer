// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { FileSessionCache } from "../data-sources/log-providers/session-cache/file-session-cache.js";
import { STANDALONE_SESSION_CACHE_BUDGET } from "../data-sources/log-providers/session-cache/session-cache-budgets.js";
import type { SessionBuild, SessionCache, SessionFileRef, SessionTier } from "../data-sources/log-providers/session-cache/session-cache.js";
import type { ApiService } from "../services/api/api-service.js";
import { createStandaloneApiService } from "./create-standalone-api-service.js";

// Task 6.2b, design §8 "Reuse and equality": through the standalone
// composition root, with the Claude Code fixtures read in place.

const fixturesRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../fixtures/claude-code");
const NOW = new Date("2026-12-01T00:00:00.000Z");
const RANGE = { since: "2026-01-01", until: "2026-12-01" };

let builds = 0;
// Settled by an hour-ahead clock, and frozen so a service that mutates a
// cached session throws instead of corrupting the next answer.
const frozenCache = (salt: string): SessionCache => {
  const inner = new FileSessionCache({ salt, budget: STANDALONE_SESSION_CACHE_BUDGET, now: () => Date.now() + 3_600_000, freezeValues: true });
  return {
    read: (tier: SessionTier, file: SessionFileRef, build: () => Promise<SessionBuild>) =>
      inner.read(tier, file, () => {
        builds += 1;
        return build();
      }),
    completeListing: (paths, ids) => inner.completeListing(paths, ids),
    pathOfId: (id) => inner.pathOfId(id),
  };
};

let settingsDir: string;
beforeEach(() => {
  builds = 0;
  settingsDir = mkdtempSync(path.join(tmpdir(), "session-cache-api-"));
});
afterEach(() => {
  rmSync(settingsDir, { recursive: true, force: true });
});

async function apiOver(cache: "on" | "off"): Promise<ApiService> {
  const api = createStandaloneApiService({
    sessionStoreDbPath: path.join(settingsDir, "missing.db"),
    debugLogsDirPaths: [],
    vscodeSettingsPath: null,
    agentTracesDbPath: null,
    agentHostUserDataDir: null,
    appSettingsDir: settingsDir,
    mitmproxyCapturesDirPath: null,
    piAgentSessionsDirPath: null,
    systemPromptLogPath: null,
    claudeCodeProjectsDirPath: fixturesRoot,
    now: () => NOW,
    ...(cache === "on" ? { sessionCache: true, sessionCacheFactory: frozenCache } : { sessionCache: false }),
  });
  await api.setActiveLogProvider("claude-code");
  return api;
}

async function everyAnswer(api: ApiService) {
  const sessions = await api.listSessions();
  const details: Session[] = [];
  const audits: unknown[] = [];
  for (const { id } of sessions) {
    details.push(await api.getSession(id));
    audits.push(await api.getSessionAudit(id));
  }
  return {
    sessions,
    details,
    audits,
    insights: await api.getInsights(RANGE),
    series: await api.getCostTimeSeries({ ...RANGE, bucket: "month" }),
    rollup: await api.getAuditRollup(RANGE),
  };
}

describe("the session cache through the standalone API", () => {
  it("answers the same with the cache on, cold and warm, as with it off", async () => {
    const expected = await everyAnswer(await apiOver("off"));
    const cached = await apiOver("on");

    expect(await everyAnswer(cached)).toEqual(expected);
    const coldBuilds = builds;
    expect(await everyAnswer(cached)).toEqual(expected);
    expect(builds).toBe(coldBuilds);
  });

  it("reflects a new projects file and a user price version with a warm cache, without building again", async () => {
    const api = await apiOver("on");
    await everyAnswer(api);
    const before = await api.getInsights(RANGE);
    const warmBuilds = builds;
    expect(before.sessions.every((session) => session.projectId === null)).toBe(true);
    expect(before.sessions.every((session) => session.cost?.priced.knownTurns === 0)).toBe(true);

    writeFileSync(
      path.join(settingsDir, "projects.json"),
      JSON.stringify({
        version: 1,
        projects: [{ id: "acme", name: "ACME", members: [{ repository: "path:/home/dev/project" }] }],
        channels: {
          priceVersions: [
            {
              id: "my-contract",
              channel: "anthropic-api",
              modelId: "claude-sonnet-5",
              currency: "USD",
              effectiveFrom: "2026-01-01",
              tiers: [{ inputUsdPerM: 1, cachedInputUsdPerM: 0.1, cacheWriteUsdPerM: 1.25, outputUsdPerM: 5 }],
              kind: "contract",
              sourceIds: [],
            },
          ],
        },
      }),
    );
    const after = await api.getInsights(RANGE);

    expect(builds).toBe(warmBuilds);
    expect(after.sessions.some((session) => session.projectId === "acme")).toBe(true);
    expect(after.sessions.some((session) => (session.cost?.priced.knownTurns ?? 0) > 0)).toBe(true);
  });
});
