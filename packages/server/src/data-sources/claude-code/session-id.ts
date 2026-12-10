// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { statSync } from "node:fs";
import crypto from "node:crypto";

// A stable hash of one session file's path + mtime — same recipe as
// pi-agent/session-id.ts's computePiFileHash: the same unmodified file
// always resolves to the same hash, and an overwritten file at the same
// path gets a fresh one rather than reusing stale content. No branch-marker
// suffix is needed here (unlike pi's computeBranchSessionId): the plan's
// one-Session-per-file decision means one file always maps to exactly one
// id, since Claude Code's own `last-prompt.leafUuid` already tells us which
// single branch is authoritative — no per-leaf addressing to encode.
export function computeClaudeCodeFileHash(filePath: string): string {
  return claudeCodeSessionIdOf(filePath, statSync(filePath).mtimeMs);
}

export function claudeCodeSessionIdOf(filePath: string, mtimeMs: number): string {
  return crypto.createHash("sha256").update(`${filePath}:${mtimeMs}`).digest("hex").slice(0, 16);
}

// Task 6.2b: one pass over the listing gives the session cache's id index
// every id at once, so an id the index lacks costs one scan, not one per read.
// The first path wins, as resolveClaudeCodeSessionFilePath's find does; a file
// gone since the listing is left out.
export function indexClaudeCodeSessionIds(sessionFiles: readonly string[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const file of sessionFiles) {
    const stats = statSync(file, { throwIfNoEntry: false });
    if (stats === undefined) continue;
    const id = claudeCodeSessionIdOf(file, stats.mtimeMs);
    if (!index.has(id)) index.set(id, file);
  }
  return index;
}

// Linear scan, no cache — matches every other provider's "reread fresh"
// posture (pi-agent-log-provider.ts's resolveBranch does the same).
export function resolveClaudeCodeSessionFilePath(sessionFiles: string[], sessionId: string): string | undefined {
  return sessionFiles.find((file) => computeClaudeCodeFileHash(file) === sessionId);
}
