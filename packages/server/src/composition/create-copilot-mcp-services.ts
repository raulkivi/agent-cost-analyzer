// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { AppSettingsStore } from "../data-sources/log-providers/app-settings.js";
import { betweenTurnsInstructions, COST_BASIS_INSTRUCTIONS, REPLAY_INSTRUCTIONS, subagentInstructions, type McpIdentity } from "../mcp/mcp-identity.js";
import { EXTENSION_TOOL_GROUPS, type McpServerDeps } from "../mcp/mcp-server.js";
import { loadVendorProfiles } from "../data-sources/vendor-profiles/loader.js";
import { createCopilotAttribution } from "./create-copilot-attribution.js";
import { createBundledPriceBookBeside } from "./create-price-book.js";
import { createTurnPricer } from "./create-turn-pricer.js";
import { composeCopilotProviders } from "./compose-copilot-providers.js";
import { createMcpServices } from "./mcp-services.js";
import type { VscodeProviderPaths } from "./providers/create-vscode-provider.js";

export interface CopilotMcpServicesOptions {
  // Every Copilot log path is explicit (the extension derives them from
  // VS Code's user-data dir, D4); null means "none", never this machine's
  // default install.
  sessionStoreDbPath: string | null;
  debugLogsDirPaths: NonNullable<VscodeProviderPaths["debugLogsDirPaths"]>;
  agentTracesDbPath: string | null;
  agentHostUserDataDir: string | null;
  // Not derived from the user-data dir: the Copilot CLI's own home (step 10.14).
  copilotHome: string | null;
  appVersion: string;
  // Step 15.13: the extension's media/vendor-profiles, with the bundled
  // price book beside it (G4: the bundle can't locate them itself).
  vendorProfilesDir: string;
}

// The extension's own name and Copilot-only wording (step 10.9): the same
// tools, but nothing about Claude Code, pi or mitmproxy, which this server
// can't read. The `provider` argument stays, because only "vscode" exists.
export const COPILOT_MCP_IDENTITY: McpIdentity = {
  name: "ai-credits-analyzer",
  title: "AI Credits Analyzer",
  deepLinkBase: "vscode://raulkivi.ai-credits-analyzer",
  description: "AI Credits, token and tool-call analysis of your local GitHub Copilot Chat sessions, by Raul Kivi.",
  instructions: [
    "Read-only analyzer of local GitHub Copilot Chat logs in VS Code (AI Credits Analyzer). It never writes, executes or reaches the network.",
    "Workflow: find a session with list_sessions (query/since/until), then drill in with get_session_cost (spend), get_session_audit and list_tool_calls (tool-call failures), and get_turn (one turn's prompt, response, usage, usage per model request and calls). For trends use get_cost_rollup, get_audit_rollup and list_findings (security, anomalies, behavior changes).",
    'Scope: only the VS Code Copilot Chat provider ("vscode") is available here, so the `provider` argument can be left out (list_log_providers shows why a source has no sessions).',
    "Units: token counts are tokens; AI Credits are GitHub Copilot's billing unit. A null figure is unknown, never zero: check knownTurns vs turns and unavailableReasons before comparing. `estimated` marks local-tokenizer estimates.",
    "Dates are ISO (YYYY-MM-DD or a timestamp), inclusive. The session tools (list_sessions, get_cost_rollup, get_audit_rollup, list_findings) compare them against each session's start; the cost tools by repository and project compare them against each turn's own date, so a session that started before the range still counts its turns dated in it.",
    "Cost by repository: list_repositories first (list_projects has no projects here: they are edited in the standalone Agent Cost Analyzer app, so every turn is in No project), then get_repository_cost or get_project_cost (over time, by model) or compare_costs (several side by side), then explain_cost_change (usage, price and mix effects) and get_price_changes for the price changes behind it.",
    COST_BASIS_INSTRUCTIONS,
    REPLAY_INSTRUCTIONS,
    subagentInstructions(false),
    betweenTurnsInstructions(false),
  ].join("\n\n"),
  logSourcesDescription: "VS Code GitHub Copilot Chat",
  providerArgDescription: 'Log provider id; only "vscode" (VS Code GitHub Copilot Chat) exists here, so this can be left out (see list_log_providers).',
};

const READ_ONLY_MESSAGE = "The MCP server doesn't change app settings";

// The MCP server only reads (architecture-reference.md §11.2): it never switches the
// active provider or saves the retention threshold. So it gets a store with
// nothing persisted that refuses writes, rather than sharing the
// extension's globalState or the standalone app's settings file (D5).
const readOnlyAppSettings: AppSettingsStore = {
  readActiveProviderId: () => undefined,
  readMinRetainedSessionLogsThreshold: () => undefined,
  writeActiveProviderId: () => {
    throw new Error(READ_ONLY_MESSAGE);
  },
  writeMinRetainedSessionLogsThreshold: () => {
    throw new Error(READ_ONLY_MESSAGE);
  },
};

// The extension's MCP server (vscode-extension.md D7, step 10.8): the same
// tools and services as the standalone stdio server, over the Copilot-only
// composition root. Like compose-copilot-providers.ts it must not import
// any other provider's module; the extension's bundle-boundary test checks
// dist/mcp-stdio.js for that.
export function createCopilotMcpServices(options: CopilotMcpServicesOptions): McpServerDeps {
  const { registry } = composeCopilotProviders({
    sessionStoreDbPath: options.sessionStoreDbPath,
    debugLogsDirPaths: options.debugLogsDirPaths,
    agentTracesDbPath: options.agentTracesDbPath,
    agentHostUserDataDir: options.agentHostUserDataDir,
    copilotHome: options.copilotHome,
    // The config check isn't an MCP tool, so no settings.json is read.
    vscodeSettingsPath: null,
    appSettings: readOnlyAppSettings,
  });
  // Step 15.13 (plan §10.1.4, D7, D19): repositories, the bundled price
  // book and the cost analyses over the Copilot provider, as the extension's
  // Dashboard has them; no projects and no billing.
  const profiles = loadVendorProfiles(options.vendorProfilesDir);
  const attribution = createCopilotAttribution(registry, profiles);
  const priceBook = createBundledPriceBookBeside(options.vendorProfilesDir);
  // Phase 14 step 14.5 (D5): replays too, on the same profiles and price book.
  return {
    ...createMcpServices(
      registry,
      options.appVersion,
      COPILOT_MCP_IDENTITY,
      attribution,
      priceBook ? createTurnPricer(priceBook) : undefined,
      priceBook,
      undefined,
      priceBook ? { profiles, priceBook } : undefined,
    ),
    ...(priceBook ? { priceBook } : {}),
    toolGroups: EXTENSION_TOOL_GROUPS,
  };
}
