// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ProductProfile } from "@agent-cost-analyzer/domain";
import { loadScenarioScripts } from "../data-sources/learn-scripts/loader.js";
import { loadVendorProfiles } from "../data-sources/vendor-profiles/loader.js";
import { LearnSimulationService } from "../services/learn-simulation/learn-simulation-service.js";
import { createSimulatedScenarioCatalog } from "../services/learn-simulation/simulated-scenario-catalog.js";
import { agentHostCatalogProbe } from "../services/config-check/agent-host-catalog-probe.js";
import { checkConfig } from "../services/config-check/config-check.js";
import type { SettingsSource } from "../services/config-check/settings-source.js";
import { ApiService } from "../services/api/api-service.js";
import { AuditQueryService } from "../services/tool-audit/audit-query-service.js";
import { composeCopilotProviders, type CopilotProviderCompositionOptions } from "./compose-copilot-providers.js";
import { createInsightsService } from "./create-insights-service.js";
import { createSessionAttributor } from "./create-session-attributor.js";
import { createBundledPriceBookBeside } from "./create-price-book.js";
import { createTurnPricer } from "./create-turn-pricer.js";
import { createCostAnalysis } from "./create-cost-analysis.js";
import { createSavingsReport } from "./create-savings-report.js";
import { createSessionReplay } from "./create-session-replay.js";
import { extensionSessionCacheFactory, resolveSessionCacheFactory, type SessionCacheCompositionOptions } from "./session-cache-factory.js";

export interface ExtensionApiServiceOptions extends Omit<CopilotProviderCompositionOptions, "sessionCacheFactory">, SessionCacheCompositionOptions {
  // The effective VS Code settings the config check judges (G6: the
  // extension passes one over vscode.workspace.getConfiguration()). Omitted,
  // the check reads the settings.json at vscodeSettingsPath.
  settingsSource?: SettingsSource;
  // G4 (vscode-extension.md §2.2): required, because the extension runs as
  // a single CJS bundle with no usable import.meta.url to default from, so it
  // can't locate the simulator's data itself.
  learnScriptsDir: string;
  vendorProfilesDir: string;
  appVersion: string;
}

// The extension's product profile (vscode-extension.md §3.3): only the
// Copilot provider is registered, so there's no provider select and no
// cross-provider wording. The extension host implements the openSetting and
// openTextDocument host commands (step 10.5), so setting fixes and
// open-in-editor are on. Session replay (step 14.7) is on exactly when the
// ApiService has a replay to answer with, which needs the bundled price book.
export function extensionProductProfile(version: string, { sessionReplay, savingsReport }: { sessionReplay: boolean; savingsReport: boolean }): ProductProfile {
  return {
    productId: "vscode-extension",
    displayName: "AI Credits Analyzer",
    version,
    features: {
      providerSelect: false,
      crossProviderInsights: false,
      settingFixes: true,
      openInEditor: true,
      sessionSidebar: true,
      vendorSimulation: true,
      // Step 15.14: Cost over time and Compare over the Copilot sessions;
      // no projects file and no billing here (D7, D19).
      costAnalysis: true,
      projectsAndBilling: false,
      sessionReplay,
      // Phase 16 SR12: on with the bundled price book, like the replay.
      savingsReport,
      // Its gauge is the status bar's (step 10.21); no allowance routes here.
      monthlyAllowance: false,
    },
  };
}

// The extension's ApiService over the Copilot-only registry and the
// extension's own settings store. Unlike create-standalone-api-service.ts
// it never imports the Express app or any non-Copilot provider; the
// extension's bundle-boundary test enforces that.
export function createExtensionApiService(options: ExtensionApiServiceOptions): ApiService {
  const { learnScriptsDir, vendorProfilesDir, appVersion, settingsSource, sessionCache, sessionCacheFactory, ...compositionOptions } = options;
  // Task 6.2b (session-cache.md §6): the extension host's budget, behind the
  // same off switch as the standalone app.
  const { registry, appSettings, resolvedVscodeSettingsPath } = composeCopilotProviders({
    ...compositionOptions,
    sessionCacheFactory: resolveSessionCacheFactory({ sessionCache, sessionCacheFactory }, extensionSessionCacheFactory),
  });

  const vendorProfiles = loadVendorProfiles(vendorProfilesDir);
  // Copilot users see VS Code wording (D13/D14).
  const learnSimulation = new LearnSimulationService(loadScenarioScripts(learnScriptsDir), vendorProfiles, "vscode-local");

  // Step 15.4: repository, vendor and channel; no projects file (D19), so
  // every turn is in No project. Step 15.6: Copilot turns priced from the
  // bundled price book, so billed and priced figures can be compared.
  const priceBook = createBundledPriceBookBeside(vendorProfilesDir);
  const attribution = createSessionAttributor({ vendorProfiles });
  const pricer = priceBook ? createTurnPricer(priceBook) : undefined;
  const insights = createInsightsService(registry, attribution, pricer);
  // Without a price book a replay can't be priced, so the method answers
  // "not available" and the UI offers no replay.
  const sessionReplay =
    priceBook && pricer ? createSessionReplay({ providers: registry, profiles: vendorProfiles, priceBook, pricer, attribution }) : undefined;

  // D10: Copilot sessions only (the registry above), priced from the bundled price book.
  const savingsReport =
    priceBook && pricer && sessionReplay
      ? createSavingsReport({ providers: registry, profiles: vendorProfiles, priceBook, pricer, attribution, replay: sessionReplay })
      : undefined;

  return new ApiService({
    registry,
    auditQueries: new AuditQueryService(registry),
    insights,
    // Step 15.14: the Dashboard's Cost over time and Compare tabs, over the
    // same dataset, with the bundled price book's documented changes.
    costAnalysis: createCostAnalysis(insights, priceBook),
    // Phase 14 step 14.5 (D5): Copilot sessions replayed on another model,
    // priced from the bundled price book with the same attribution and
    // pricer as the Dashboard.
    ...(sessionReplay ? { sessionReplay } : {}),
    ...(savingsReport ? { savingsReport } : {}),
    settings: appSettings,
    checkConfig: (minRetainedSessionLogsThreshold) =>
      checkConfig({
        settings: settingsSource,
        settingsPath: resolvedVscodeSettingsPath,
        minRetainedSessionLogsThreshold,
        agentHostCatalogPresent: agentHostCatalogProbe(compositionOptions.agentHostUserDataDir),
      }),
    learnScenarios: createSimulatedScenarioCatalog(learnSimulation),
    learnSimulation,
    appVersion,
    productProfile: extensionProductProfile(appVersion, { sessionReplay: sessionReplay !== undefined, savingsReport: savingsReport !== undefined }),
  });
}
