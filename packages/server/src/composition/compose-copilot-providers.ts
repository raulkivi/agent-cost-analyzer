// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { LogProviderRegistry } from "../data-sources/log-providers/registry.js";
import type { AppSettingsStore } from "../data-sources/log-providers/app-settings.js";
import {
  createVscodeProvider,
  resolveVscodeSettingsPathOption,
  type VscodeProviderPaths,
} from "./providers/create-vscode-provider.js";
import type { SessionCacheFactory } from "./session-cache-factory.js";

export interface CopilotProviderCompositionOptions extends VscodeProviderPaths {
  // Required here: the extension derives it from VS Code's own user-data
  // dir (D4) or passes null, and never falls back to this machine's
  // default install.
  agentHostUserDataDir: string | null;
  // Required too, so every caller says where the event logs are read from
  // (the extension passes resolveCopilotHome(), as the CLI resolves it).
  copilotHome: string | null;
  vscodeSettingsPath?: string | null;
  // The extension's own store (D5: its globalState), never the standalone
  // app's settings file, so neither product changes the other's settings.
  appSettings: AppSettingsStore;
  // Task 6.2b: the VS Code provider's session cache, already resolved by the
  // caller (createExtensionApiService); omitted, nothing is cached.
  sessionCacheFactory?: SessionCacheFactory;
}

// The extension's composition root (vscode-extension.md §3.1, G11): the
// VS Code / Copilot Chat provider only. It must not import any other
// provider's module, directly or transitively — the extension's
// bundle-boundary test fails the build if one leaks in.
export function composeCopilotProviders(options: CopilotProviderCompositionOptions) {
  const registry = new LogProviderRegistry([createVscodeProvider(options, options.sessionCacheFactory)], options.appSettings);

  return {
    registry,
    appSettings: options.appSettings,
    resolvedVscodeSettingsPath: resolveVscodeSettingsPathOption(options.vscodeSettingsPath),
  };
}
