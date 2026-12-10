// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { ClaudeCodeLogProvider, CLAUDE_CODE_SESSION_CACHE_SALT } from "../../data-sources/claude-code/claude-code-log-provider.js";
import { resolveClaudeCodeProjectsDir } from "../../platform/claude-code-paths/resolve-claude-code-projects-dir.js";
import { NoSessionCache } from "../../data-sources/log-providers/session-cache/session-cache.js";
import type { SessionCacheFactory } from "../session-cache-factory.js";

export interface ClaudeCodeProviderPaths {
  claudeCodeProjectsDirPath?: string | null;
}

// Standalone app only (vscode-extension.md G11). Without a factory the
// provider reads every file on every call, as before task 6.2b.
export function createClaudeCodeProvider(
  paths: ClaudeCodeProviderPaths = {},
  sessionCacheFactory: SessionCacheFactory = () => new NoSessionCache(),
): ClaudeCodeLogProvider {
  return new ClaudeCodeLogProvider({
    projectsDirPath:
      paths.claudeCodeProjectsDirPath !== undefined ? paths.claudeCodeProjectsDirPath : resolveClaudeCodeProjectsDir(),
    sessionCache: sessionCacheFactory(CLAUDE_CODE_SESSION_CACHE_SALT),
  });
}
