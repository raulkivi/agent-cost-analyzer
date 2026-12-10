// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { classicSessionDependencies, storeRowsDigest } from "./classic-session-dependencies.js";

let folder: string;
let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "classic-deps-"));
  folder = path.join(root, "session-1");
  mkdirSync(folder);
  for (const name of ["main.jsonl", "searchSubagent-call_b.jsonl", "runSubagent-Explore-call_a.jsonl", "system_prompt_0.json", "notes.txt"]) {
    writeFileSync(path.join(folder, name), "");
  }
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("classicSessionDependencies", () => {
  it("declares the folder and its subagent logs for the summary", () => {
    expect(classicSessionDependencies(path.join(folder, "main.jsonl"), "summary", "/db/agent-traces.db")).toEqual([
      folder,
      path.join(folder, "runSubagent-Explore-call_a.jsonl"),
      path.join(folder, "searchSubagent-call_b.jsonl"),
    ]);
  });

  it("declares every other entry and agent-traces.db with its write-ahead log and rollback journal for the detail", () => {
    expect(classicSessionDependencies(path.join(folder, "main.jsonl"), "detail", "/db/agent-traces.db")).toEqual([
      folder,
      path.join(folder, "notes.txt"),
      path.join(folder, "runSubagent-Explore-call_a.jsonl"),
      path.join(folder, "searchSubagent-call_b.jsonl"),
      path.join(folder, "system_prompt_0.json"),
      "/db/agent-traces.db",
      "/db/agent-traces.db-journal",
      "/db/agent-traces.db-wal",
    ]);
    expect(classicSessionDependencies(path.join(folder, "main.jsonl"), "detail", null)).not.toContain("/db/agent-traces.db");
  });

  it("throws when the folder cannot be listed, so the cache keeps nothing", () => {
    expect(() => classicSessionDependencies(path.join(root, "gone", "main.jsonl"), "summary", null)).toThrow();
  });
});

describe("storeRowsDigest", () => {
  it("is a SHA-256 that changes with any column and not with nothing", () => {
    const rows = [{ id: "s", summary: "a", turn_count: 1 }, [{ turn_index: 0, user_message: "hi" }]];

    expect(storeRowsDigest(rows)).toMatch(/^[0-9a-f]{64}$/);
    expect(storeRowsDigest(structuredClone(rows))).toBe(storeRowsDigest(rows));
    expect(storeRowsDigest([{ id: "s", summary: "b", turn_count: 1 }, rows[1]])).not.toBe(storeRowsDigest(rows));
    expect(storeRowsDigest([rows[0], [{ turn_index: 0, user_message: "ho" }]])).not.toBe(storeRowsDigest(rows));
  });

  it("digests bigint columns without throwing", () => {
    expect(storeRowsDigest({ id: 1n })).not.toBe(storeRowsDigest({ id: 1 }));
  });
});
