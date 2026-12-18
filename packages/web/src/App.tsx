// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useMemo, useState } from "react";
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
import { learnProfilesOf, useSimulationModel, useVendorComparison } from "./features/learn-simulation/index.js";
import { isSimulatedScenario, useSessionTurnsView } from "./features/session-turns/index.js";
import { useReplay } from "./features/replay/index.js";
import { useSettings } from "./features/settings/index.js";
import { CenterColumn } from "./shell/CenterColumn.js";
import { hostActionsFor } from "./shell/host-actions.js";
import { shellLayoutFor } from "./shell/shell-layout.js";
import { ShellBody } from "./shell/ShellBody.js";
import { ShellHeader } from "./shell/ShellHeader.js";
import { ShellPane } from "./shell/ShellPane.js";
import { useAdviceSelection } from "./shell/use-advice-selection.js";
import { useHostEvents } from "./shell/use-host-events.js";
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
  const { route, nav, notify, logProviders, features, vendorProfiles } = shell;
  const { mode, centerView, inspector } = nav.view;
  const lists = useShellLists(logProviders.activeProviderId);
  useHostEvents({
    currentRoute: shell.currentRoute,
    mode,
    leaveMode,
    changeMode: handleModeChange,
    exportAdvice: advice.exportOne,
    selectSession: nav.selectSession,
  });

  const host = getHostCapabilities();
  // The config banner, the retention threshold and the color theme.
  const settings = useSettings({ colorModeEnabled: host.colorMode === true, onError: setFetchError });
  const hostActions = hostActionsFor(features, host, setFetchError);

  // Step 13.7: the model Learn replays its scenarios on, which decides which
  // copy of the open scenario is loaded.
  const learnProfiles = useMemo(() => learnProfilesOf(vendorProfiles), [vendorProfiles]);
  const simulation = useSimulationModel({
    enabled: features.vendorSimulation,
    profiles: learnProfiles,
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
    profiles: learnProfiles,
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

  // Transient state that belongs to the old mode.
  function leaveMode(): void {
    advice.clear();
    turnsView.closeDetails();
  }

  function handleModeChange(next: Mode): void {
    leaveMode();
    nav.setMode(next);
  }

  // One pane for the turns view's drawer and the wide layout's right column.
  const rightColumn = (
    <ShellPane
      mode={mode}
      session={session}
      vendorsTab={features.vendorSimulation}
      simulated={sessionIsSimulated}
      vendors={vendors}
      replay={replay}
    />
  );

  const page = (
    <main ref={containerRef} data-layout={layout}>
      <ShellHeader
        shell={shell}
        layout={layout}
        settings={settings}
        fetchError={fetchError}
        backControl={backControl}
        connectAgent={host.connectAgent === true}
        onModeChange={handleModeChange}
        onFixSetting={hostActions.fixSetting}
      />

      <Inspectors session={session} onOpenPromptInEditor={hostActions.openPromptInEditor} />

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
