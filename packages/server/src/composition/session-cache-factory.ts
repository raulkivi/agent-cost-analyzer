// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { FileSessionCache } from "../data-sources/log-providers/session-cache/file-session-cache.js";
import { EXTENSION_SESSION_CACHE_BUDGET, STANDALONE_SESSION_CACHE_BUDGET } from "../data-sources/log-providers/session-cache/session-cache-budgets.js";
import { NoSessionCache, type SessionCache } from "../data-sources/log-providers/session-cache/session-cache.js";
import { sessionCacheEnabledFromEnv } from "../platform/session-cache/session-cache-from-env.js";

/** Builds one provider's session cache; the provider passes its own salt. */
export type SessionCacheFactory = (salt: string) => SessionCache;

export const standaloneSessionCacheFactory: SessionCacheFactory = (salt) =>
  new FileSessionCache({ salt, budget: STANDALONE_SESSION_CACHE_BUDGET });

/** The VS Code extension host, which other extensions share (design §6). */
export const extensionSessionCacheFactory: SessionCacheFactory = (salt) =>
  new FileSessionCache({ salt, budget: EXTENSION_SESSION_CACHE_BUDGET });

export interface SessionCacheCompositionOptions {
  /** Task 6.2b: false turns the session cache off; omitted, AGENT_COST_ANALYZER_SESSION_CACHE decides (on by default). */
  sessionCache?: boolean;
  /** Tests inject one, for example to count builds or freeze values. */
  sessionCacheFactory?: SessionCacheFactory;
}

// The option wins over the environment, so a test or an embedding host can
// say what it wants whatever the shell exports.
export function resolveSessionCacheFactory(options: SessionCacheCompositionOptions, fallback: SessionCacheFactory): SessionCacheFactory {
  const enabled = options.sessionCache ?? sessionCacheEnabledFromEnv();
  return enabled ? (options.sessionCacheFactory ?? fallback) : () => new NoSessionCache();
}
