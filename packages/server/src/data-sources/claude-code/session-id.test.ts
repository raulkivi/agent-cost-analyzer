// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  claudeCodeSessionIdOf,
  computeClaudeCodeFileHash,
  indexClaudeCodeSessionIds,
  resolveClaudeCodeSessionFilePath,
} from "./session-id.js";

describe("computeClaudeCodeFileHash", () => {
  let dir: string;
  let filePath: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "claude-code-session-id-"));
    filePath = path.join(dir, "session.jsonl");
    writeFileSync(filePath, "content");
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("computes a stable hash for the same unmodified file", () => {
    expect(computeClaudeCodeFileHash(filePath)).toBe(computeClaudeCodeFileHash(filePath));
  });

  it("computes a 16-character lowercase-hex hash", () => {
    expect(computeClaudeCodeFileHash(filePath)).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("resolveClaudeCodeSessionFilePath", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "claude-code-session-id-resolve-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("finds the file whose computed hash matches the given session id", () => {
    const fileA = path.join(dir, "a.jsonl");
    const fileB = path.join(dir, "b.jsonl");
    writeFileSync(fileA, "a");
    writeFileSync(fileB, "b");

    const targetId = computeClaudeCodeFileHash(fileB);

    expect(resolveClaudeCodeSessionFilePath([fileA, fileB], targetId)).toBe(fileB);
  });

  it("returns undefined when no file matches", () => {
    const fileA = path.join(dir, "a.jsonl");
    writeFileSync(fileA, "a");

    expect(resolveClaudeCodeSessionFilePath([fileA], "does-not-exist")).toBeUndefined();
  });
});

// Task 6.2b: the id index's fallback hashes each listed path once, so an id
// the index does not hold costs one scan, not one scan per read.
describe("indexClaudeCodeSessionIds", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "claude-code-session-id-index-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("maps each file's id to its path, the same id computeClaudeCodeFileHash gives", () => {
    const fileA = path.join(dir, "a.jsonl");
    const fileB = path.join(dir, "b.jsonl");
    writeFileSync(fileA, "a");
    writeFileSync(fileB, "b");

    const index = indexClaudeCodeSessionIds([fileA, fileB]);

    expect([...index]).toEqual([
      [computeClaudeCodeFileHash(fileA), fileA],
      [computeClaudeCodeFileHash(fileB), fileB],
    ]);
  });

  it("skips a listed file that is gone by the time it is hashed", () => {
    const fileA = path.join(dir, "a.jsonl");
    writeFileSync(fileA, "a");

    const index = indexClaudeCodeSessionIds([path.join(dir, "gone.jsonl"), fileA]);

    expect([...index.values()]).toEqual([fileA]);
  });

  it("derives the id from the path and mtime alone", () => {
    const fileA = path.join(dir, "a.jsonl");
    writeFileSync(fileA, "a");

    expect(claudeCodeSessionIdOf(fileA, statSync(fileA).mtimeMs)).toBe(computeClaudeCodeFileHash(fileA));
    expect(claudeCodeSessionIdOf(fileA, 1)).not.toBe(claudeCodeSessionIdOf(fileA, 2));
  });
});
