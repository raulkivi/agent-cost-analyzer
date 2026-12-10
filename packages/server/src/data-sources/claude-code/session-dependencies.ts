// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { subagentsDirOf } from "./subagent-transcript-path.js";

/**
 * Task 6.2b (session-cache.md §2.3): the files besides the session file that a
 * Claude Code build reads, for the session cache's version. The folder itself
 * is declared even when absent, so its creation is a change. Every entry is
 * declared, not only the allow-listed names the build reads: a superset only
 * costs a stat each, a missed file would serve stale figures.
 */
export function claudeCodeSessionDependencies(sessionFilePath: string): string[] {
  const folder = subagentsDirOf(sessionFilePath);
  const stats = statSync(folder, { throwIfNoEntry: false });
  if (stats === undefined || !stats.isDirectory()) return [folder];
  return [folder, ...readdirSync(folder).sort().map((name) => path.join(folder, name))];
}
