// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import {
  MitmproxyLogProvider,
  MITMPROXY_SESSION_CACHE_SALT,
} from "../../data-sources/log-providers/mitmproxy/mitmproxy-log-provider.js";
import { NoSessionCache } from "../../data-sources/log-providers/session-cache/session-cache.js";
import type { SessionCacheFactory } from "../session-cache-factory.js";
import { defaultMitmExchangeDecoders } from "../../data-sources/log-providers/mitmproxy/decoders/default-decoders.js";
import { resolveMitmproxyCapturesDir } from "../../data-sources/log-providers/mitmproxy/resolve-mitmproxy-captures-dir.js";

export interface MitmproxyProviderPaths {
  mitmproxyCapturesDirPath?: string | null;
  // The captures dir defaults to a folder under the app's settings dir.
  appSettingsDir: string;
}

// Standalone app only (vscode-extension.md G11). Without a factory the
// provider reads every file on every call, as before task 6.2b.
export function createMitmproxyProvider(
  paths: MitmproxyProviderPaths,
  sessionCacheFactory: SessionCacheFactory = () => new NoSessionCache(),
): MitmproxyLogProvider {
  return new MitmproxyLogProvider({
    capturesDirPath:
      paths.mitmproxyCapturesDirPath !== undefined
        ? paths.mitmproxyCapturesDirPath
        : resolveMitmproxyCapturesDir(paths.appSettingsDir),
    decoders: defaultMitmExchangeDecoders,
    sessionCache: sessionCacheFactory(MITMPROXY_SESSION_CACHE_SALT),
  });
}
