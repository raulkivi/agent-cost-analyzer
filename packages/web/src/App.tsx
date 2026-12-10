// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useState } from "react";
import { AppHeader } from "./components/AppHeader.js";
import { ConnectAgent } from "./components/mcp-setup/ConnectAgent.js";
import { getHostCapabilities } from "./host/current-host-capabilities.js";
import { performanceMarks as pagePerformanceMarks, type PerformanceMarks } from "./lib/performance-marks.js";
import { useContainerWidth } from "./lib/use-container-width.js";
import type { RouteSource } from "./routes/route-source.js";
import { RouteProvider } from "./routes/route-context.js";
import type { Mode } from "./routes/shell-view.js";
import { providerReady } from "./routes/use-provider-route.js";
import { useRouteSession } from "./state/use-route-session.js";
import type { ViewStateStorage } from "./state/view-state-storage.js";
import { Inspectors } from "./features/inspectors/index.js";
import { useSimulationModel, useVendorComparison } from "./features/learn-simulation/index.js";
import { isSimulatedScenario, useSessionTurnsView } from "./features/session-turns/index.js";
import { useReplay } from "./features/replay/index.js";
import { ConfigBanner, SettingsAllowance, useSettings } from "./features/settings/index.js";
import { useAdviceSelection } from "./shell/use-advice-selection.js";
import { useHostEvents } from "./shell/use-host-events.js";
import { CenterColumn } from "./shell/CenterColumn.js";
import { shellLayoutFor } from "./shell/shell-layout.js";
import { ShellBody } from "./shell/ShellBody.js";
import { ShellPane } from "./shell/ShellPane.js";
import { usePerformanceMark } from "./shell/use-performance-mark.js";
import { useShellBootstrap } from "./shell/use-shell-bootstrap.js";
import { useShellLists } from "./shell/use-shell-lists.js";

interface AppProps {
  // Where the §3.5 timing marks go; the page's own Performance API unless a
  // test passes a fake.
  performanceMarks?: PerformanceMarks;
  // Where the route lives (route-grammar.md §7): the address bar's hash in
  // the standalone app; without one, an in-memory history of this mount.
  routeSource?: RouteSource;
  // Where the last route is kept, for a host that restores it on start.
  lastRouteStorage?: ViewStateStorage;
  // Show the header's own Back button (the host has no browser Back).
  backControl?: boolean;
}

export function App({ performanceMarks = pagePerformanceMarks, routeSource, lastRouteStorage, backControl = false }: AppProps = {}) {
  const [fetchError, setFetchError] = useState<string | null>(null);
  const advice = useAdviceSelection();
  // §3.5 Layout: by the panel's own width, not the window's.
  const [containerRef, containerWidth] = useContainerWidth<HTMLElement>();
  // The turns view's columns and details drawer, kept while other views show.
  const turnsView = useSessionTurnsView();
  const shell = useShellBootstrap({ performanceMarks, routeSource, lastRouteStorage, onError: setFetchError });
  const { route, currentRoute, nav, notice, notify, logProviders, productProfile, profileSettled, features, health, vendorProfiles } = shell;
  const { mode, centerView, inspector } = nav.view;
  const { providers, activeProviderId } = logProviders;

  const lists = useShellLists(activeProviderId);

  useHostEvents({ currentRoute, mode, leaveMode, changeMode: handleModeChange, exportAdvice: advice.exportOne, selectSession: nav.selectSession });

  const host = getHostCapabilities();
  // The config banner, the retention threshold and the color theme.
  const settings = useSettings({ colorModeEnabled: host.colorMode === true, onError: setFetchError });
  const { openSetting, openTextDocument } = host;
  const handleFixSetting =
    features.settingFixes && openSetting
      ? (settingId: string) => {
          openSetting(settingId).catch((error: Error) => setFetchError(error.message));
        }
      : undefined;
  const handleOpenPromptInEditor =
    features.openInEditor && openTextDocument
      ? (text: string) => {
          openTextDocument(text, "plaintext").catch((error: Error) => setFetchError(error.message));
        }
      : undefined;

  // Step 13.7: the model Learn replays its scenarios on, which decides which
  // copy of the open scenario is loaded.
  const simulation = useSimulationModel({
    enabled: features.vendorSimulation,
    profiles: vendorProfiles,
    sessions: lists.sessions,
  });
  const routeSession = useRouteSession({
    route: route.route,
    providerReady: providerReady(route.route, logProviders),
    scenarios: lists.scenarios,
    simulationModelId: simulation.modelId,
    correct: route.correct,
    notice: notify,
    onError: setFetchError,
  });
  const { session } = routeSession;
  const sessionIsSimulated = isSimulatedScenario(mode, session);

  // Step 13.8: the same scenario on each vendor's models.
  const vendors = useVendorComparison({
    enabled: features.vendorSimulation,
    scenarioId: sessionIsSimulated && session !== null ? session.id : null,
    profiles: vendorProfiles,
  });

  // Phase 14 step 14.7: the open Analyze session replayed on another model;
  // its options are the route's (task 3.6).
  const replay = useReplay({
    control: route,
    session,
    enabled: mode === "analyze" && features.sessionReplay,
    profiles: vendorProfiles,
  });

  const inspectorShown = session !== null && inspector !== "none";
  const frame = shellLayoutFor({ features, mode, centerView, width: containerWidth });
  const { layout } = frame;
  const list = lists.forMode(mode);

  // After the commit that put the first session or scenario list on screen.
  usePerformanceMark(performanceMarks, "data-ready", list.load.status === "ready");

  // The header's choice: the route names the provider (a push), and the
  // server switches to it, as it always did, even to the one already active.
  function handleProviderChange(id: string): void {
    nav.changeProvider(id);
    logProviders.choose(id);
  }

  // Transient state that belongs to the old mode.
  function leaveMode(): void {
    advice.clear();
    turnsView.closeDetails();
  }

  function handleModeChange(next: Mode): void {
    leaveMode();
    nav.setMode(next);
  }

  const rightColumn = (
    <ShellPane mode={mode} session={session} vendorsTab={features.vendorSimulation} simulated={sessionIsSimulated} vendors={vendors} replay={replay} />
  );

  const page = (
    <main ref={containerRef} data-layout={layout}>
      <AppHeader
        mode={mode}
        onModeChange={handleModeChange}
        {...settings.header}
        providers={providers}
        activeProviderId={activeProviderId}
        onProviderChange={handleProviderChange}
        displayName={productProfile?.displayName}
        providerSelect={features.providerSelect}
        profilePending={!profileSettled}
        allowance={features.monthlyAllowance && mode === "analyze" ? <SettingsAllowance narrow={layout === "narrow"} /> : undefined}
        back={backControl ? { enabled: route.canGoBack, onBack: route.back } : undefined}
        connectAgent={host.connectAgent ? <ConnectAgent /> : undefined}
        statusText={health ? `status: ${health.status} · v${health.version}` : "Checking server…"}
      />
      {fetchError && (
        <p role="alert" className="fetch-error">
          {fetchError}
        </p>
      )}
      {notice && <p role="status" className="fetch-error">{notice}</p>}
      <ConfigBanner settings={settings} onFixSetting={handleFixSetting} />

      <Inspectors session={session} onOpenPromptInEditor={handleOpenPromptInEditor} />

      <ShellBody
        shell={shell}
        frame={frame}
        hidden={inspectorShown}
        list={list}
        session={session}
        advice={advice}
        copyToClipboard={host.copyToClipboard}
        center={
          <CenterColumn
            shell={shell}
            frame={frame}
            open={routeSession}
            turnsView={turnsView}
            pane={rightColumn}
            replay={replay}
            simulation={simulation}
            simulated={sessionIsSimulated}
          />
        }
        pane={rightColumn}
      />
    </main>
  );
  // Features reach the route through this provider, never the source itself.
  return <RouteProvider control={route}>{page}</RouteProvider>;
}
