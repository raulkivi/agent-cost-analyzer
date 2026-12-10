// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { statSync } from "node:fs";
import crypto from "node:crypto";

const BRANCH_MARKER = "__branch__";

// A stable hash of one session file's path + mtime, same reasoning as
// mitmproxy's computeHarSessionId: the same unmodified file always resolves
// to the same hash, and an overwritten file at the same path gets a fresh
// one rather than reusing stale content.
export function computePiFileHash(filePath: string): string {
  return piFileHashOf(filePath, statSync(filePath).mtimeMs);
}

export function piFileHashOf(filePath: string, mtimeMs: number): string {
  return crypto.createHash("sha256").update(`${filePath}:${mtimeMs}`).digest("hex").slice(0, 16);
}

// Task 6.2b: one pass over the listing gives the session cache's id index
// every file hash at once, so an id the index lacks costs one scan, not one
// per read. The first path wins, as the old lookup's find did; a file gone
// since the listing is left out.
export function indexPiSessionFileHashes(sessionFiles: readonly string[]): Map<string, string> {
  const index = new Map<string, string>();
  for (const file of sessionFiles) {
    const stats = statSync(file, { throwIfNoEntry: false });
    if (stats === undefined) continue;
    const hash = piFileHashOf(file, stats.mtimeMs);
    if (!index.has(hash)) index.set(hash, file);
  }
  return index;
}

/** The file part of a pi session id: the whole id for an unforked file. */
export function piFileHashOfSessionId(sessionId: string): string {
  return parseBranchSessionId(sessionId)?.fileHash ?? sessionId;
}

// A composite id addressing one branch (leaf) of one session file:
// `<computePiFileHash(filePath)>__branch__<leafEntryId>`. Unlike mitmproxy's
// numeric segment index, pi's leaf ids are its own entry ids (typically
// uuids, which contain hyphens), so a plain "-" separator would be ambiguous
// — `__branch__` is used instead, since computePiFileHash's output is a
// fixed lowercase-hex slice that can never contain it.
export function computeBranchSessionId(filePath: string, leafId: string): string {
  return `${computePiFileHash(filePath)}${BRANCH_MARKER}${leafId}`;
}

export interface ParsedBranchSessionId {
  fileHash: string;
  leafId: string;
}

export function parseBranchSessionId(sessionId: string): ParsedBranchSessionId | null {
  const markerIndex = sessionId.indexOf(BRANCH_MARKER);
  if (markerIndex === -1) {
    return null;
  }
  const fileHash = sessionId.slice(0, markerIndex);
  const leafId = sessionId.slice(markerIndex + BRANCH_MARKER.length);
  if (!fileHash || !leafId) {
    return null;
  }
  return { fileHash, leafId };
}
