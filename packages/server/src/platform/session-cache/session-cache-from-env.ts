// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// Ledger v2 task 6.2b, owner decision 3 "meanwhile" (session-cache.md §10):
// the session cache's off switch, an environment variable with no user
// interface. A composition option given by the caller wins over it.
export const SESSION_CACHE_ENV = "AGENT_COST_ANALYZER_SESSION_CACHE";

const ON = new Set(["", "on", "1", "true"]);
const OFF = new Set(["off", "0", "false"]);

export function sessionCacheEnabledFromEnv(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  const raw = env[SESSION_CACHE_ENV];
  if (raw === undefined) return true;
  const value = raw.trim().toLowerCase();
  if (ON.has(value)) return true;
  if (OFF.has(value)) return false;
  // A typo must not leave the cache on while the user believes it is off.
  throw new Error(`${SESSION_CACHE_ENV} must be "on" or "off", not "${raw}"`);
}
