// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { PiAgentLogProvider, PI_SESSION_CACHE_SALT } from "../../data-sources/pi-agent/pi-agent-log-provider.js";
import { NoSessionCache } from "../../data-sources/log-providers/session-cache/session-cache.js";
import type { SessionCacheFactory } from "../session-cache-factory.js";
import { resolvePiAgentSessionsDir } from "../../platform/pi-agent-paths/resolve-pi-agent-sessions-dir.js";
import { resolvePiSystemPromptLogPath } from "../../platform/pi-agent-paths/resolve-pi-system-prompt-log-path.js";

export interface PiAgentProviderPaths {
  piAgentSessionsDirPath?: string | null;
  systemPromptLogPath?: string | null;
}

// Standalone app only (vscode-extension.md G11). Without a factory the
// provider reads every file on every call, as before task 6.2b.
export function createPiAgentProvider(
  paths: PiAgentProviderPaths = {},
  sessionCacheFactory: SessionCacheFactory = () => new NoSessionCache(),
): PiAgentLogProvider {
  return new PiAgentLogProvider({
    sessionsDirPath:
      paths.piAgentSessionsDirPath !== undefined ? paths.piAgentSessionsDirPath : resolvePiAgentSessionsDir(),
    systemPromptLogPath:
      paths.systemPromptLogPath !== undefined ? paths.systemPromptLogPath : resolvePiSystemPromptLogPath(),
    sessionCache: sessionCacheFactory(PI_SESSION_CACHE_SALT),
  });
}
