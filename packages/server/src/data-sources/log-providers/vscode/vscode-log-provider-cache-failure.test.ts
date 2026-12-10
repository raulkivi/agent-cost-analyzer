// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { countingSessionCache } from "../../../test-support/counting-session-cache.js";
import { seedCopilotSessionStore, USAGE_SESSION_ID, writeUsageDebugLog } from "../../../test-support/copilot-session-store.js";
import { VscodeLogProvider, VSCODE_SESSION_CACHE_SALT } from "./vscode-log-provider.js";

// Task 6.2b, design §5: a failed build is not kept. The list degrades a
// session whose debug log cannot be read to "usage unavailable" after the
// cache, so a transient error is never served again.
const failures = vi.hoisted(() => ({ next: 0 }));
vi.mock("../../jsonl/classic-usage-reader.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../jsonl/classic-usage-reader.js")>();
  return {
    ...actual,
    readClassicUsage: (input: Parameters<typeof actual.readClassicUsage>[0]) => {
      if (failures.next > 0) {
        failures.next -= 1;
        return Promise.reject(new Error("transient read failure"));
      }
      return actual.readClassicUsage(input);
    },
  };
});

let root: string;
beforeEach(() => {
  failures.next = 0;
  root = mkdtempSync(path.join(tmpdir(), "vscode-cache-failure-"));
  seedCopilotSessionStore(path.join(root, "session-store.db"), "2026-09-01T10:00:00.000Z");
  writeUsageDebugLog(path.join(root, "debug-logs"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function cachedProvider() {
  const cache = countingSessionCache({ salt: VSCODE_SESSION_CACHE_SALT });
  const provider = new VscodeLogProvider({
    sessionStoreDbPath: path.join(root, "session-store.db"),
    debugLogsDirPaths: [path.join(root, "debug-logs")],
    agentTracesDbPath: null,
    sessionCache: cache,
  });
  return { provider, cache };
}

describe("VscodeLogProvider with the session cache: failures", () => {
  it("degrades a list entry whose build failed, then builds it again on the next list", async () => {
    const { provider, cache } = cachedProvider();

    failures.next = 1;
    const [degraded] = await provider.listSessions();
    const [retried] = await provider.listSessions();

    expect(degraded?.id).toBe(USAGE_SESSION_ID);
    expect(degraded?.usageDataAvailable).toBe(false);
    expect(retried?.usageDataAvailable).toBe(true);
    expect(cache.count("summary")).toBe(2);
  });

  it("does not keep a failed detail build: the next read builds again and succeeds", async () => {
    const { provider, cache } = cachedProvider();

    failures.next = 1;
    await expect(provider.readSession(USAGE_SESSION_ID)).rejects.toThrow("transient read failure");
    const retried = await provider.readSession(USAGE_SESSION_ID);

    expect(retried?.usageDataAvailable).toBe(true);
    expect(cache.count("detail")).toBe(2);
  });
});
