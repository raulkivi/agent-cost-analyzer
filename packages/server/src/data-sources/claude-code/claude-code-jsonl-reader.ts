// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { existsSync } from "node:fs";
import { readRecordLines } from "../../platform/files/read-record-lines.js";

// Generic line shape for Claude Code CLI's own JSONL session format
// (confirmed against real captures under ~/.claude/projects on this
// machine, not from published docs): every line is one node of a
// `uuid`/`parentUuid` tree — forks happen on message-edit/resend, not an
// append-only flat history. Unlike pi's format there is no separate
// "session" header line; per-session metadata (`cwd`, `gitBranch`, `slug`,
// `sessionId`, ...) rides on ordinary entries instead (see title-resolver.ts
// and session-tree.ts). Deliberately loose beyond `type`/`uuid`/
// `parentUuid` — defensive, version-tolerant parsing, same posture as
// pi-jsonl-reader.ts, since per-type payload shape (`message`, `usage`,
// `attachment`, `toolUseResult`, ...) isn't re-validated here, only carried
// through to the stage that knows what it needs.
export interface ClaudeCodeRawEntry {
  type: string;
  uuid?: string;
  parentUuid?: string | null;
  [key: string]: unknown;
}

export function parseClaudeCodeJsonlLine(line: string): ClaudeCodeRawEntry | null {
  const trimmed = line.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as { type?: unknown }).type === "string"
    ) {
      return parsed as ClaudeCodeRawEntry;
    }
    return null;
  } catch {
    return null;
  }
}

const TYPE_PREFIX = '{"type":"';

/**
 * The record's type when the line opens with it, as Claude Code writes its
 * metadata records (`{"type":"api-request-blob",...`), without parsing the
 * line. Undefined for any other line, which must then be parsed. A reader that
 * drops every record of some types uses it to skip their parse (fix B2).
 */
export function leadingRecordType(line: string): string | undefined {
  if (!line.startsWith(TYPE_PREFIX)) return undefined;
  const end = line.indexOf('"', TYPE_PREFIX.length);
  if (end < 0) return undefined;
  const type = line.slice(TYPE_PREFIX.length, end);
  return type.includes("\\") ? undefined : type;
}

export interface ClaudeCodeSessionReadResult {
  entries: ClaudeCodeRawEntry[];
  rawLineCount: number;
}

// Streams the file line-by-line (never fully buffered), mirroring
// pi-jsonl-reader.ts's readPiSessionFile — files under ~/.claude/projects
// range 1.6KB-31MB (median 336KB) per the plan's real-capture survey, so
// whole-file parsing isn't an option. Malformed lines are counted in
// rawLineCount but otherwise skipped, never thrown.
export async function readClaudeCodeSessionFile(filePath: string): Promise<ClaudeCodeSessionReadResult> {
  if (!existsSync(filePath)) {
    return { entries: [], rawLineCount: 0 };
  }

  const entries: ClaudeCodeRawEntry[] = [];
  let rawLineCount = 0;

  for await (const line of readRecordLines(filePath)) {
    if (!line.trim()) {
      continue;
    }
    rawLineCount += 1;

    const parsed = parseClaudeCodeJsonlLine(line);
    if (parsed) {
      entries.push(parsed);
    }
  }

  return { entries, rawLineCount };
}
