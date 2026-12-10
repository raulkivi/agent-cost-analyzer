// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import path from "node:path";
import { SUBAGENT_LOG_NAME } from "../../jsonl/subagent-log-path.js";

/**
 * Task 6.2b (session-cache.md §2.3): the files besides main.jsonl that a
 * classic session's build reads, for the session cache's version. The
 * session folder itself is declared, so an entry added, removed or renamed is
 * a change. The summary reads the subagent logs; the detail also reads the
 * prompt artifacts main.jsonl names, so it declares every entry, and
 * agent-traces.db with its write-ahead log when one is configured. The
 * rollback journal too: a reader that waited out a long write and read
 * nothing (agent-traces.db degrades to no traces) must not be kept once the
 * journal is gone, and a commit's last step only deletes the journal. A
 * folder that cannot be listed throws, and the cache then keeps nothing.
 */
export function classicSessionDependencies(
  mainJsonlPath: string,
  tier: "summary" | "detail",
  agentTracesDbPath: string | null,
): string[] {
  const folder = path.dirname(mainJsonlPath);
  const main = path.basename(mainJsonlPath);
  const entries = readdirSync(folder)
    .filter((name) => name !== main && (tier === "detail" || SUBAGENT_LOG_NAME.test(name)))
    .sort()
    .map((name) => path.join(folder, name));
  const traces =
    tier === "detail" && agentTracesDbPath ? [agentTracesDbPath, `${agentTracesDbPath}-journal`, `${agentTracesDbPath}-wal`] : [];
  return [folder, ...entries, ...traces];
}

/**
 * The store rows a build reads, as one SHA-256: they are not files, so they
 * reach the version through the file reference's variant. The same rows give
 * the same digest; any changed column gives another.
 */
export function storeRowsDigest(rows: unknown): string {
  const json = JSON.stringify(rows, (_key, value: unknown) => (typeof value === "bigint" ? `${value}n` : value));
  return createHash("sha256").update(json ?? "undefined").digest("hex");
}
