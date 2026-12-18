// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The real-data checks' read-only rule for settings. Each check fingerprints the
// settings files and the app's config dir before and after its run. A failure
// must name the path that moved: a running Claude Code session rewrites
// ~/.claude.json every few seconds, which is not the check writing a setting.
// A fingerprint maps path -> content hash, or "absent" / "present" for a file or
// directory that is missing or there, so a file that appears is "added", not
// "modified". Paths are printed with the home directory as ~ (no owner path in
// the output).
import { homedir } from "node:os";
import path from "node:path";

export type Fingerprint = ReadonlyMap<string, string>;

export type PathChangeKind = "modified" | "added" | "removed";

export interface PathChange {
  path: string;
  change: PathChangeKind;
}

const ABSENT = "absent";

// Sorted by path, so the printed list reads the same on every run.
export function changedPaths(before: Fingerprint, after: Fingerprint): PathChange[] {
  const changes: PathChange[] = [];
  const paths = new Set([...before.keys(), ...after.keys()]);
  for (const file of paths) {
    const was = before.get(file) ?? ABSENT;
    const now = after.get(file) ?? ABSENT;
    if (was === now) continue;
    if (was === ABSENT) changes.push({ path: file, change: "added" });
    else if (now === ABSENT) changes.push({ path: file, change: "removed" });
    else changes.push({ path: file, change: "modified" });
  }
  return changes.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

// Only the home directory is replaced: a sibling such as /home/ownerlike is a different folder.
export function tildePath(file: string, home: string = homedir()): string {
  if (file === home) return "~";
  const prefix = home.endsWith(path.sep) ? home : home + path.sep;
  return file.startsWith(prefix) ? `~${file.slice(home.length)}` : file;
}

export function redactChanges(changes: readonly PathChange[], home: string = homedir()): PathChange[] {
  return changes.map(({ path: file, change }) => ({ path: tildePath(file, home), change }));
}

export function formatChanges(changes: readonly PathChange[]): string {
  return changes.map(({ path: file, change }) => `${file} (${change})`).join(", ");
}
