// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { statSync } from "node:fs";
import crypto from "node:crypto";

// A stable hash of one capture file's path + mtime — the same unmodified
// file always resolves to the same hash across restarts, and a
// re-exported/overwritten file at the same path gets a fresh hash rather
// than silently reusing stale content. A file may split into more than one
// session (see computeSegmentSessionId below); this hash identifies the
// file, not a session by itself.
export function computeHarSessionId(filePath: string): string {
  return harFileHashOf(filePath, statSync(filePath).mtimeMs);
}

export function harFileHashOf(filePath: string, mtimeMs: number): string {
  return crypto.createHash("sha256").update(`${filePath}:${mtimeMs}`).digest("hex").slice(0, 16);
}

// Task 6.2b: one pass over the listing gives the session cache's id index
// every file hash at once, so an id the index lacks costs one scan, not one
// per read. The first path wins, as the old lookup's find did; a file gone
// since the listing is left out.
export function indexHarFileHashes(captureFiles: readonly string[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const file of captureFiles) {
    const stats = statSync(file, { throwIfNoEntry: false });
    if (stats === undefined) continue;
    const hash = harFileHashOf(file, stats.mtimeMs);
    if (!index.has(hash)) index.set(hash, file);
  }
  return index;
}

// A composite id addressing one idle-gap-split segment of one capture file:
// `<computeHarSessionId(filePath)>-<segmentIndex>`. Plain string
// concatenation, not a second hash — computeHarSessionId's output is a
// fixed 16-char lowercase-hex sha256 slice, which can never itself contain
// "-", so parseSegmentSessionId can split on the *last* "-" and
// unambiguously recover both parts without reading any file content,
// preserving readSession's/readTurnDetail's cheap stat-only file lookup.
export function computeSegmentSessionId(filePath: string, segmentIndex: number): string {
  return `${computeHarSessionId(filePath)}-${segmentIndex}`;
}

export interface ParsedSegmentSessionId {
  fileHash: string;
  segmentIndex: number;
}

// Rejects anything not shaped like <hash>-<non-negative integer> — e.g. a
// stale/foreign id or a hand-typed unknown id like "does-not-exist" — by
// returning null rather than throwing, so callers can short-circuit
// straight to the LogProvider contract's "unknown id -> null" behavior
// before touching the filesystem at all.
export function parseSegmentSessionId(sessionId: string): ParsedSegmentSessionId | null {
  const separatorIndex = sessionId.lastIndexOf("-");
  if (separatorIndex === -1) {
    return null;
  }
  const fileHash = sessionId.slice(0, separatorIndex);
  const segmentIndexPart = sessionId.slice(separatorIndex + 1);
  if (!/^\d+$/.test(segmentIndexPart)) {
    return null;
  }
  return { fileHash, segmentIndex: Number(segmentIndexPart) };
}
