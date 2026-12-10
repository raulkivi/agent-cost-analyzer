// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { claudeCodeSessionDependencies } from "./session-dependencies.js";

describe("claudeCodeSessionDependencies", () => {
  let dir: string;
  let sessionFile: string;
  let subagentsDir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "claude-code-session-dependencies-"));
    sessionFile = path.join(dir, "s1.jsonl");
    subagentsDir = path.join(dir, "s1", "subagents");
    writeFileSync(sessionFile, "");
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("declares the subagents folder alone when the session has none, so its creation is a change", () => {
    expect(claudeCodeSessionDependencies(sessionFile)).toEqual([subagentsDir]);
  });

  it("declares the folder and every entry in it, sorted, whatever the names", () => {
    mkdirSync(subagentsDir, { recursive: true });
    for (const name of ["agent-b.jsonl", "agent-a.meta.json", "agent-a.jsonl", "notes.txt"]) {
      writeFileSync(path.join(subagentsDir, name), "x");
    }

    expect(claudeCodeSessionDependencies(sessionFile)).toEqual([
      subagentsDir,
      path.join(subagentsDir, "agent-a.jsonl"),
      path.join(subagentsDir, "agent-a.meta.json"),
      path.join(subagentsDir, "agent-b.jsonl"),
      path.join(subagentsDir, "notes.txt"),
    ]);
  });

  it("declares the folder alone when the subagents path is a file, not a folder", () => {
    mkdirSync(path.dirname(subagentsDir), { recursive: true });
    writeFileSync(subagentsDir, "not a folder");

    expect(claudeCodeSessionDependencies(sessionFile)).toEqual([subagentsDir]);
  });
});
