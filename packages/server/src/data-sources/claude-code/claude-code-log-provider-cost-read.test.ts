// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { countingSessionCache } from "../../test-support/counting-session-cache.js";
import { costSessionOf } from "../log-providers/cost-session.js";
import { canReadCostSession } from "../log-providers/log-provider.js";
import type { ClaudeCodeSubagentAuditReader } from "./claude-code-subagent-audit.js";
import { readClaudeCodeSubagentAudit } from "./claude-code-subagent-audit.js";
import { ClaudeCodeLogProvider } from "./claude-code-log-provider.js";

// Session cache §13: the Claude Code cost read. The listing builds each file's
// cost session anyway (it only drops the turns for the summary), so it keeps
// it in the cost tier and the cost reads after it build nothing. The full read
// still builds the tool-call audit, and a held full session serves a cost read.

const fixturesRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../fixtures/claude-code");
const auditCase = path.join(fixturesRoot, "subagents", "tool-audit-fork");

function countingAudit(): { reader: ClaudeCodeSubagentAuditReader; calls: () => number } {
  let calls = 0;
  return {
    reader: (input) => {
      calls += 1;
      return readClaudeCodeSubagentAudit(input);
    },
    calls: () => calls,
  };
}

describe("ClaudeCodeLogProvider cost read", () => {
  it("is a cost session reader", () => {
    expect(canReadCostSession(new ClaudeCodeLogProvider({ projectsDirPath: fixturesRoot }))).toBe(true);
  });

  it("serves every listed session's cost read from what the listing built", async () => {
    const cache = countingSessionCache({ salt: "cc-test" });
    const audit = countingAudit();
    const provider = new ClaudeCodeLogProvider({ projectsDirPath: fixturesRoot, sessionCache: cache, subagentAudit: audit.reader });
    const listed = await provider.listSessions();

    for (const { id } of listed) expect(await provider.readCostSession(id)).not.toBeNull();

    expect(listed.length).toBeGreaterThan(3);
    expect([cache.count("cost"), cache.count("detail"), audit.calls()]).toEqual([0, 0, 0]);
    expect(cache.inner.stats().costs.entries).toBe(cache.count("summary"));
  });

  it("builds the full session with its audit after a cost read, and serves later cost reads from it", async () => {
    const cache = countingSessionCache({ salt: "cc-test" });
    const audit = countingAudit();
    const provider = new ClaudeCodeLogProvider({ projectsDirPath: auditCase, sessionCache: cache, subagentAudit: audit.reader });
    const [summary] = await provider.listSessions();
    const id = summary!.id;

    const cost = await provider.readCostSession(id);
    const full = await provider.readSession(id);
    const costAgain = await provider.readCostSession(id);

    expect(full?.turns.some((turn) => turn.toolCalls.length > 0)).toBe(true);
    expect(cost?.turns.every((turn) => turn.toolCalls.length === 0)).toBe(true);
    expect(costAgain).toEqual(cost);
    expect(costAgain).toEqual(costSessionOf(full!));
    expect([cache.count("detail"), audit.calls()]).toEqual([1, 1]);
  });

  it("answers null for an unknown id, as the full read does", async () => {
    const provider = new ClaudeCodeLogProvider({ projectsDirPath: fixturesRoot });

    await expect(provider.readCostSession("no-such-session")).resolves.toBeNull();
  });
});
