// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { TurnUsage } from "@agent-cost-analyzer/domain";
import { ClaudeCodeRunTranscriptCache } from "./claude-code-run-cache.js";
import { readClaudeCodeSessionFile } from "./claude-code-jsonl-reader.js";
import { foldClaudeCodeSubagentUsage } from "./session-subagent-usage.js";
import { SUBAGENT_COUNTED_ELSEWHERE_NOTE, SUBAGENT_TOO_MANY_REASON, SUBAGENT_TRANSCRIPT_MISSING_REASON } from "./subagent-attribution.js";
import { branchOf } from "./subagent-case-loader.js";
import { copySubagentFixtureCase, makeSubagentCapFolder } from "./subagent-fixture-builders.js";
import { MAX_CLAUDE_CODE_SUBAGENT_FILES_PER_SESSION } from "./subagent-transcript-path.js";
import { extractTurnUsage } from "./usage-extractor.js";

const tempDirs: string[] = [];
const tempDir = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "session-subagents-"));
  tempDirs.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function fold(sessionFile: string, siblings: string[] = [], onSiblingsRead: () => void = () => {}) {
  const sessionEntries = (await readClaudeCodeSessionFile(sessionFile)).entries;
  const { branch, turnGroups } = branchOf(sessionEntries);
  const turnUsages = turnGroups.map(extractTurnUsage);
  const result = await foldClaudeCodeSubagentUsage(
    { sessionFilePath: sessionFile, siblingSessionFilePaths: () => {
        onSiblingsRead();
        return siblings;
      },
      sessionEntries, branch, turnGroups, turnUsages },
    new ClaudeCodeRunTranscriptCache(),
  );
  return { turnUsages, ...result };
}

const outputOf = (usage: Pick<TurnUsage, "output">) => (usage.output.known ? usage.output.value : null);

describe("foldClaudeCodeSubagentUsage", () => {
  it("leaves a session without subagent folders as it is", async () => {
    const copy = copySubagentFixtureCase("failed-launch", tempDir());

    const { turnUsages, usages, sessionUnknownReasons } = await fold(copy.sessionFile);

    expect(usages).toEqual(turnUsages);
    expect(sessionUnknownReasons).toEqual([]);
  });

  it("adds a linked run to the turn that started it and keeps the main agent's own figures", async () => {
    const copy = copySubagentFixtureCase("linked-run", tempDir());

    const { turnUsages, usages, sessionUnknownReasons } = await fold(copy.sessionFile);

    const folded = usages.find((usage) => usage.subagents !== undefined && usage.subagents.length > 0);
    expect(folded?.subagents).toHaveLength(1);
    expect(outputOf(folded!)).toBeGreaterThan(outputOf(folded!.ownUsage!)!);
    expect(usages.reduce((sum, usage) => sum + (outputOf(usage) ?? 0), 0)).toBeGreaterThan(
      turnUsages.reduce((sum, usage) => sum + (outputOf(usage) ?? 0), 0),
    );
    expect(sessionUnknownReasons).toEqual([]);
  });

  it("does not count a run whose call is off the active branch, and names it for the oracle", async () => {
    const copy = copySubagentFixtureCase("off-branch-call", tempDir());

    const { turnUsages, usages, offBranchRunIds } = await fold(copy.sessionFile);

    expect(offBranchRunIds).toHaveLength(1);
    expect(usages.map(outputOf)).toEqual(turnUsages.map(outputOf));
  });

  it("makes the session's totals unknown, with the reason, when a folder is over the file cap", async () => {
    const copy = makeSubagentCapFolder(tempDir(), MAX_CLAUDE_CODE_SUBAGENT_FILES_PER_SESSION + 1);

    const { usages, sessionUnknownReasons } = await fold(copy.sessionFile);

    expect(sessionUnknownReasons).toContain(SUBAGENT_TOO_MANY_REASON);
    const total = usages.reduce((sum, usage) => (usage.output.known && sum !== null ? sum + usage.output.value : null), 0 as number | null);
    expect(total).toBeNull();
    const unknown = usages.find((usage) => !usage.output.known);
    expect(unknown?.output).toEqual({ known: false, reason: expect.stringContaining(SUBAGENT_TOO_MANY_REASON) });
    expect(unknown?.ownUsage?.output.known).toBe(true);
  });

  it("counts a run another session's folder holds in that session only (D7)", async () => {
    const root = tempDir();
    const copy = copySubagentFixtureCase("linked-run", root);
    const otherId = "d4d4d4d4-0002-4000-8000-000000000002";
    const otherSubagents = path.join(copy.projectDir, otherId, "subagents");
    mkdirSync(otherSubagents, { recursive: true });
    for (const name of readdirSync(copy.subagentsDir).filter((entry) => /^agent-[A-Za-z0-9]+\.(meta\.json|jsonl)$/.test(entry))) {
      renameSync(path.join(copy.subagentsDir, name), path.join(otherSubagents, name));
    }
    const otherFile = path.join(copy.projectDir, `${otherId}.jsonl`);
    writeFileSync(otherFile, `${JSON.stringify({ type: "user", uuid: "o1", parentUuid: null, message: { role: "user", content: "x" } })}\n`);

    const withSibling = await fold(copy.sessionFile, [otherFile]);
    const without = await fold(copy.sessionFile);

    expect(withSibling.usages.every((usage) => (usage.subagents ?? []).length === 0)).toBe(true);
    expect(withSibling.notesByTurn.size).toBe(1);
    expect([...withSibling.notesByTurn.values()][0]).toContain(SUBAGENT_COUNTED_ELSEWHERE_NOTE);
    expect(withSibling.sessionUnknownReasons).toEqual([]);
    expect(withSibling.usages.every((usage) => usage.output.known)).toBe(true);
    // Without the sibling the run is simply missing: the turn is unknown.
    expect(without.usages.some((usage) => !usage.output.known)).toBe(true);
  });

  // Task 6.2b: reading other sessions' folders puts files outside the session's
  // declared dependencies into its figures, so the provider must know when it
  // happened (the session cache then does not keep the build).
  it("asks for the sibling list only when a call found no run of its own", async () => {
    const linked = copySubagentFixtureCase("linked-run", tempDir());
    const missing = copySubagentFixtureCase("missing-transcript", tempDir());
    let linkedReads = 0;
    let missingReads = 0;

    await fold(linked.sessionFile, [], () => (linkedReads += 1));
    await fold(missing.sessionFile, [], () => (missingReads += 1));

    expect(linkedReads).toBe(0);
    expect(missingReads).toBe(1);
  });
});

// ---- a placed unknown run versus a session-level reason ------------------

const ts = (seconds: number): string => new Date(Date.UTC(2026, 9, 20, 10, 0, seconds)).toISOString();

/** Three turns of one round each; the turns in `withAgentCall` start an `Agent` call that leaves no transcript. */
function writeThreeTurnSession(dir: string, withAgentCall: readonly number[]): string {
  const projectDir = path.join(dir, "project");
  mkdirSync(projectDir, { recursive: true });
  const lines: unknown[] = [];
  let parent: string | null = null;
  const push = (entry: Record<string, unknown> & { uuid: string }) => {
    lines.push({ ...entry, parentUuid: parent });
    parent = entry.uuid;
  };
  for (const turn of [0, 1, 2]) {
    const base = turn * 10;
    const callId = `toolu_call_${turn}`;
    const hasCall = withAgentCall.includes(turn);
    push({ type: "user", uuid: `u${turn}`, timestamp: ts(base), message: { role: "user", content: "Made-up prompt." } });
    push({
      type: "assistant",
      uuid: `a${turn}`,
      timestamp: ts(base + 1),
      requestId: `req_${turn}`,
      message: {
        id: `msg_${turn}`,
        model: "claude-sonnet-5-5",
        content: hasCall ? [{ type: "tool_use", id: callId, name: "Agent", input: {} }] : [{ type: "text", text: "Made-up answer." }],
        usage: { input_tokens: 10 * (turn + 1), cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 5 * (turn + 1), cache_creation: { ephemeral_1h_input_tokens: 0 } },
      },
    });
    if (hasCall) {
      push({ type: "user", uuid: `r${turn}`, timestamp: ts(base + 2), message: { role: "user", content: [{ type: "tool_result", tool_use_id: callId, content: "Done." }] } });
    }
  }
  const sessionFile = path.join(projectDir, "d4d4d4d4-0003-4000-8000-000000000003.jsonl");
  writeFileSync(sessionFile, `${lines.map((line) => JSON.stringify(line)).join("\n")}\n`);
  return sessionFile;
}

describe("a placed unknown subagent run versus a session-level reason", () => {
  it.each([2, 0])("an Agent call with no transcript on turn %i makes only that turn unknown", async (unknownTurn) => {
    const { turnUsages, usages, sessionUnknownReasons } = await fold(writeThreeTurnSession(tempDir(), [unknownTurn]));

    expect(sessionUnknownReasons).toEqual([]);
    for (const [index, usage] of usages.entries()) {
      if (index !== unknownTurn) {
        expect(usage.output).toEqual(turnUsages[index]!.output);
        expect(usage.uncachedInput).toEqual(turnUsages[index]!.uncachedInput);
        continue;
      }
      expect(usage.output).toEqual({ known: false, reason: SUBAGENT_TRANSCRIPT_MISSING_REASON });
      expect(usage.uncachedInput.known).toBe(false);
      expect(usage.ownUsage?.output).toEqual(turnUsages[index]!.output);
    }
  });

  it("a run that fits no turn still marks the first turn with usage unknown", async () => {
    const sessionFile = writeThreeTurnSession(tempDir(), [1]);
    const subagentsDir = path.join(sessionFile.replace(/\.jsonl$/, ""), "subagents");
    mkdirSync(subagentsDir, { recursive: true });
    // No meta, no call names it, and its first line precedes every turn: unmatched.
    const line = { type: "assistant", uuid: "x1", parentUuid: null, timestamp: new Date(Date.UTC(2026, 0, 1)).toISOString(), requestId: "req_x", agentId: "aunm1", message: { id: "msg_x", model: "claude-haiku-5", content: [], usage: { input_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 1 } } };
    writeFileSync(path.join(subagentsDir, "agent-aunm1.jsonl"), `${JSON.stringify(line)}\n`);

    const { usages, sessionUnknownReasons, turnUsages } = await fold(sessionFile);

    expect(sessionUnknownReasons).toHaveLength(1);
    expect(usages[0]!.output.known).toBe(false);
    expect(usages[0]!.ownUsage?.output).toEqual(turnUsages[0]!.output);
    expect(usages[2]!.output).toEqual(turnUsages[2]!.output);
    // The call on turn 1 has no run of its own, so that turn is unknown as well.
    expect(usages[1]!.output.known).toBe(false);
  });

  it("an unusable subagents folder keeps the session reason on the first turn, and each call's turn unknown", async () => {
    const sessionFile = writeThreeTurnSession(tempDir(), [2]);
    const sessionDir = sessionFile.replace(/\.jsonl$/, "");
    mkdirSync(sessionDir, { recursive: true });
    writeFileSync(path.join(sessionDir, "subagents"), "not a folder");

    const { usages, sessionUnknownReasons, turnUsages } = await fold(sessionFile);

    expect(sessionUnknownReasons).toHaveLength(1);
    expect(usages[0]!.output).toEqual({ known: false, reason: expect.stringContaining(sessionUnknownReasons[0]!) });
    expect(usages[0]!.ownUsage?.output).toEqual(turnUsages[0]!.output);
    expect(usages[1]!.output).toEqual(turnUsages[1]!.output);
    expect(usages[2]!.output.known).toBe(false);
  });
});
