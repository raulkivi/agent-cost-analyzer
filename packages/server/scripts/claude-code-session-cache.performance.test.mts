// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ClaudeCodeLogProvider } from "../src/data-sources/claude-code/claude-code-log-provider.js";
import { FileSessionCache } from "../src/data-sources/log-providers/session-cache/file-session-cache.js";
import { STANDALONE_SESSION_CACHE_BUDGET } from "../src/data-sources/log-providers/session-cache/session-cache-budgets.js";
import type { SessionCache } from "../src/data-sources/log-providers/session-cache/session-cache.js";
import { writeFixture } from "./perf-baseline-lib.mjs";
import { generatePerfFixture } from "./perf-fixture-lib.mjs";

// Task 6.2b, design §8 "Timing": 200 generated Claude Code sessions of 20
// turns. A warm list stats each file and reads the summary tier; it must cost
// under a fifth of the cold list, and each file must be built once.
const SESSIONS = 200;
const ATTEMPTS = 3;

describe(`ClaudeCodeLogProvider.listSessions over ${SESSIONS} sessions with the session cache`, () => {
  let dir: string;
  let provider: ClaudeCodeLogProvider;
  let builds = 0;

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "cc-session-cache-performance-"));
    writeFixture(generatePerfFixture({ sessions: SESSIONS, turnsPerSession: 20, seed: 1 }), dir);
    // The files were just written: an hour-ahead clock treats them as settled.
    const inner = new FileSessionCache({ salt: "cc1", budget: STANDALONE_SESSION_CACHE_BUDGET, now: () => Date.now() + 3_600_000 });
    const counting: SessionCache = {
      read: (tier, file, build) =>
        inner.read(tier, file, () => {
          builds += 1;
          return build();
        }),
      completeListing: (paths, ids) => inner.completeListing(paths, ids),
      pathOfId: (id) => inner.pathOfId(id),
    };
    provider = new ClaudeCodeLogProvider({ projectsDirPath: dir, sessionCache: counting });
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("lists warm in under a fifth of the cold list, building each file once", async () => {
    const coldStart = performance.now();
    expect(await provider.listSessions()).toHaveLength(SESSIONS);
    const coldMs = performance.now() - coldStart;

    const warmMs: number[] = [];
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const start = performance.now();
      expect(await provider.listSessions()).toHaveLength(SESSIONS);
      warmMs.push(performance.now() - start);
    }
    console.info(`listSessions over ${SESSIONS} sessions: cold ${coldMs.toFixed(1)} ms, warm ${warmMs.map((ms) => ms.toFixed(1)).join(", ")} ms`);

    expect(Math.min(...warmMs)).toBeLessThan(coldMs / 5);
    expect(builds).toBe(SESSIONS);
  });
});
