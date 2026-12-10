// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useEffect, useRef, useState } from "react";
import {
  selectSessionPayloadSchema,
  type ProductProfile,
  type Session,
  type VendorProfileSummary,
} from "@agent-cost-analyzer/domain";
import { onHostEvent } from "./api-client/host-events.js";
import { fetchHealth, type HealthResponse } from "./api-client/health.js";
import { fetchLearnScenarios } from "./api-client/learn-scenarios.js";
import { fetchProductProfile } from "./api-client/product-profile.js";
import { fetchVendorProfiles } from "./api-client/vendor-simulation.js";
import { fetchSessions } from "./api-client/sessions.js";
import { AdviceExportDialog } from "./components/AdviceExportDialog.js";
import { AdviceExportTriggerBar } from "./components/AdviceExportTriggerBar.js";
import { AppHeader } from "./components/AppHeader.js";
import { ConnectAgent } from "./components/mcp-setup/ConnectAgent.js";
import { SessionList } from "./components/SessionList.js";
import { AsyncView } from "./components/ui/AsyncView.js";
import { Blueprint } from "./components/ui/Blueprint.js";
import { SegmentedControl } from "./components/ui/SegmentedControl.js";
import { getHostCapabilities } from "./host/current-host-capabilities.js";
import { performanceMarks as pagePerformanceMarks, type PerformanceMarks } from "./lib/performance-marks.js";
import { useContainerWidth } from "./lib/use-container-width.js";
import { MemoryRouteSource } from "./routes/memory-route-source.js";
import { parseRoute, routeCapabilitiesFor } from "./routes/route.js";
import type { RouteSource } from "./routes/route-source.js";
import { RouteProvider } from "./routes/route-context.js";
import type { CenterView, Mode } from "./routes/shell-view.js";
import { providerReady, useProviderRoute } from "./routes/use-provider-route.js";
import { useRoute } from "./routes/use-route.js";
import { useRouteNotice } from "./routes/use-route-notice.js";
import { useShellNavigation } from "./routes/use-shell-navigation.js";
import { useLogProviders } from "./state/use-log-providers.js";
import { useRouteSession } from "./state/use-route-session.js";
import type { ViewStateStorage } from "./state/view-state-storage.js";
import { AllSessionsRollup } from "./features/all-sessions-rollup/index.js";
import { Inspectors } from "./features/inspectors/index.js";
import { SimulationBar, SimulationSources, VendorDifferences, VendorsPanel, useSimulationModel, useVendorComparison } from "./features/learn-simulation/index.js";
import { isSimulatedScenario, SessionPane, SessionTurns, useSessionTurnsView } from "./features/session-turns/index.js";
import { SessionToolAudit } from "./features/session-tool-audit/index.js";
import { ReplayCompare, ReplayControls, ReplayStrip, ReplayTurnNote, useReplay } from "./features/replay/index.js";
import { SavingsFeature } from "./features/savings/index.js";
import { Dashboard } from "./features/dashboard/index.js";
import { ConfigBanner, SettingsAllowance, useSettings } from "./features/settings/index.js";
import { EMPTY_STATES } from "./shell/empty-states.js";
import { FALLBACK_FEATURES } from "./shell/fallback-features.js";
import { centerColumnStyle, gridColumns, shellLayoutFor } from "./shell/shell-layout.js";

// A session or scenario list's fetch (§3.5 States).
type ListLoad = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; items: Session[] };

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
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [scenarioList, setScenarioList] = useState<ListLoad>({ status: "loading" });
  const [scenarioAttempt, setScenarioAttempt] = useState(0);
  const [sessionList, setSessionList] = useState<ListLoad>({ status: "loading" });
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [adviceSelection, setAdviceSelection] = useState<Set<string>>(new Set());
  const [adviceDialogOpen, setAdviceDialogOpen] = useState(false);
  // The vendor profiles behind Learn's model picker and the replay's: fetched
  // here because both features share them.
  const [vendorProfiles, setVendorProfiles] = useState<VendorProfileSummary[]>([]);
  const [productProfile, setProductProfile] = useState<ProductProfile | null>(null);
  // Whether the profile has resolved or failed: until then the header holds
  // its brand area (no product's wordmark or provider select can flash).
  const [profileSettled, setProfileSettled] = useState(false);
  // §3.5 Layout: by the panel's own width, not the window's.
  const [containerRef, containerWidth] = useContainerWidth<HTMLElement>();
  // The turns view's columns and details drawer, kept while other views show.
  const turnsView = useSessionTurnsView();

  // The profile's flags and the host's capabilities become plain props:
  // each component only gets the callback or flag it needs (ISP), and an
  // affordance shows only when the product offers it and the host can do it.
  const features = productProfile?.features ?? FALLBACK_FEATURES;
  // The view state is the route's (task 2.2): mode, provider, session or
  // scenario, view, turn, inspector, pane and the dashboard's state.
  const [source] = useState(() => routeSource ?? new MemoryRouteSource());
  const route = useRoute(source, { capabilities: profileSettled ? routeCapabilitiesFor(features) : null, lastRoute: lastRouteStorage });
  const { notice, notify } = useRouteNotice(route.hash);
  const logProviders = useLogProviders(setFetchError);
  useProviderRoute({ control: route, providers: logProviders, notice: notify });
  const nav = useShellNavigation(route, logProviders.activeProviderId);
  const { mode, centerView, inspector } = nav.view;
  const { providers, activeProviderId } = logProviders;

  useEffect(() => {
    performanceMarks.mark("first-render");
  }, [performanceMarks]);

  // Once at startup. A failure is not an error the user can act on (e.g. an
  // older server without GET /api/product): the fallback features apply.
  useEffect(() => {
    fetchProductProfile()
      .then(setProductProfile)
      .catch(() => undefined)
      .finally(() => setProfileSettled(true));
  }, []);

  const simulationEnabled = features.vendorSimulation;
  // Step 14.7: Analyze's Replay on picker lists the same vendor profiles.
  const sessionReplayEnabled = features.sessionReplay;
  useEffect(() => {
    if (!simulationEnabled && !sessionReplayEnabled) return;
    fetchVendorProfiles()
      .then(setVendorProfiles)
      .catch((error: Error) => setFetchError(error.message));
  }, [simulationEnabled, sessionReplayEnabled]);

  useEffect(() => {
    fetchHealth()
      .then(setHealth)
      .catch((error: Error) => setFetchError(error.message));
  }, []);

  useEffect(() => {
    setScenarioList({ status: "loading" });
    fetchLearnScenarios()
      .then((items) => setScenarioList({ status: "ready", items }))
      .catch((error: Error) => setScenarioList({ status: "error", message: error.message }));
  }, [scenarioAttempt]);

  // Re-fetches whenever the active Analyze-mode provider changes, so the
  // list reflects whichever provider GET /api/sessions currently reads from
  // (architecture.md §5's "reloads the same GET /api/sessions resource").
  useEffect(() => {
    let cancelled = false;
    setSessionList({ status: "loading" });
    fetchSessions()
      .then((items) => !cancelled && setSessionList({ status: "ready", items }))
      .catch((error: Error) => !cancelled && setSessionList({ status: "error", message: error.message }));
    return () => {
      cancelled = true;
    };
  }, [activeProviderId, sessionAttempt]);

  // The extension's sidebar picked a session (D10, the selectSession event):
  // handled like a click in the session list. The subscription is made once;
  // it calls whichever handler the latest render built.
  const selectSessionFromHost = useRef<(payload: unknown) => void>(() => undefined);
  // The "Open Learn mode" command (openLearn event): the same, for Learn.
  const openLearnFromHost = useRef<() => void>(() => undefined);
  useEffect(() => {
    selectSessionFromHost.current = handleSelectSessionEvent;
    openLearnFromHost.current = handleOpenLearnEvent;
  });
  useEffect(() => onHostEvent("selectSession", (payload) => selectSessionFromHost.current(payload)), []);
  useEffect(() => onHostEvent("openLearn", () => openLearnFromHost.current()), []);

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
    enabled: simulationEnabled,
    profiles: vendorProfiles,
    sessions: sessionList.status === "ready" ? sessionList.items : [],
  });
  const routeSession = useRouteSession({
    route: route.route,
    providerReady: providerReady(route.route, logProviders),
    scenarios: scenarioList.status === "ready" ? scenarioList.items : null,
    simulationModelId: simulation.modelId,
    correct: route.correct,
    notice: notify,
    onError: setFetchError,
  });
  const { session } = routeSession;
  const sessionIsSimulated = isSimulatedScenario(mode, session);

  // Step 13.8: the same scenario on each vendor's models.
  const vendors = useVendorComparison({
    enabled: simulationEnabled,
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

  const extensionScope = !features.crossProviderInsights;
  const savingsTab =
    features.savingsReport && mode === "analyze" ? (
      <SavingsFeature
        providers={providers.map((provider) => ({ id: provider.id, label: provider.label }))}
        copilotOnly={extensionScope}
        openSessionLabel={extensionScope ? "Open session" : "Open in Analyze"}
        onOpenSession={(ref) => nav.openSession(features.providerSelect ? ref.providerId : nav.provider, ref.sessionId)}
      />
    ) : undefined;

  const inspectorShown = session !== null && inspector !== "none";
  const { layout, listColumn, centerViewOptions, showDashboard, showSavings, savingsInDashboard, fullWidthView, hideRightColumn } =
    shellLayoutFor({ features, mode, centerView, width: containerWidth });
  const listLoad = mode === "learn" ? scenarioList : sessionList;
  const listForMode = listLoad.status === "ready" ? listLoad.items : [];
  const listLoaded = listLoad.status === "ready";

  // After the commit that put the first session or scenario list on screen.
  useEffect(() => {
    if (listLoaded) {
      performanceMarks.mark("data-ready");
    }
  }, [listLoaded, performanceMarks]);
  // The dashboard reads every provider, so an empty active provider must
  // not hide it.
  const showEmptyState = listLoaded && listForMode.length === 0 && !fullWidthView;
  // Use the fully-fetched session (with turns/systemPrompt/toolInventory) in
  // place of its lightweight list summary when it's the currently open one —
  // fetchSessions() only returns per-session summaries, so the advice bundle
  // would otherwise report an empty turn history for Analyze-mode sessions.
  const adviceSessions = listForMode
    .filter((candidate) => adviceSelection.has(candidate.id))
    .map((candidate) => (session?.id === candidate.id ? session : candidate));

  // The header's choice: the route names the provider (a push), and the
  // server switches to it, as it always did, even to the one already active.
  function handleProviderChange(id: string): void {
    nav.changeProvider(id);
    logProviders.choose(id);
  }

  // Transient state that belongs to the old mode.
  function leaveMode(): void {
    setAdviceSelection(new Set());
    setAdviceDialogOpen(false);
    turnsView.closeDetails();
  }

  function handleModeChange(next: Mode): void {
    leaveMode();
    nav.setMode(next);
  }

  function handleToggleAdvice(picked: Session): void {
    setAdviceSelection((current) => {
      const next = new Set(current);
      if (next.has(picked.id)) {
        next.delete(picked.id);
      } else {
        next.add(picked.id);
      }
      return next;
    });
  }

  // A page that restores its last route no longer starts in Learn, so the
  // command goes there through the route from any Analyze view. In Learn
  // (the list or a scenario) it leaves everything as it is: no entry, and
  // nothing closed. The route is read from the source, not from this render,
  // so an event between a render and its effects sees the newest one.
  function handleOpenLearnEvent(): void {
    const kind = parseRoute(source.current()).kind;
    if (kind === "learn" || kind === "scenario") return;
    handleModeChange("learn");
  }

  function handleSelectSessionEvent(payload: unknown): void {
    const parsed = selectSessionPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      return;
    }
    if ((parsed.data.mode ?? "analyze") !== mode) leaveMode();
    if (parsed.data.adviceDialog && parsed.data.mode !== "learn") {
      setAdviceSelection(new Set([parsed.data.sessionId]));
      setAdviceDialogOpen(true);
    }
    nav.selectSession(parsed.data);
  }

  // The right column (session turns' pane): beside the table at wide widths;
  // in the turns view's drawer otherwise (§3.5 Layout). Learn's vendor
  // simulation and the replay add their parts to it here.
  const rightColumn = (
    <SessionPane
      session={session}
      vendorsTab={features.vendorSimulation}
      vendors={sessionIsSimulated && <VendorsPanel vendors={vendors} />}
      turnNote={(turn) =>
        mode === "analyze" ? <ReplayTurnNote turn={turn} replay={replay} /> : sessionIsSimulated && <VendorDifferences turn={turn} vendors={vendors} />
      }
    />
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

      {/* Kept (hidden) while an inspector is open, so the control that opened
          it is still there to take focus back when it closes (§3.5). */}
      <div hidden={inspectorShown}>
        {showEmptyState ? (
          <div className="empty-state-wrap">
            <Blueprint className="empty-state-card">
              <AsyncView
                status="empty"
                loadingText=""
                empty={{
                  title: EMPTY_STATES[mode].title,
                  body: EMPTY_STATES[mode].body,
                  action:
                    mode === "analyze"
                      ? {
                          label: features.crossProviderInsights
                            ? "Open the dashboard across all providers"
                            : "Open the dashboard",
                          onClick: () => nav.setCenterView("dashboard"),
                        }
                      : undefined,
                }}
              />
            </Blueprint>
          </div>
        ) : (
          <div className="app-grid" style={{ gridTemplateColumns: gridColumns(layout, listColumn) }}>
            {listColumn && (
            <div className="list-column" style={fullWidthView ? { display: "none" } : undefined}>
              <AsyncView
                status={listLoad.status}
                loadingText={mode === "learn" ? "Loading scenarios…" : "Loading sessions…"}
                readyText={`${listForMode.length} ${mode === "learn" ? "scenarios" : "sessions"} loaded.`}
                skeleton="list"
                error={
                  listLoad.status === "error"
                    ? {
                        title: mode === "learn" ? "Couldn't load the Learn scenarios" : "Couldn't load the session list",
                        details: listLoad.message,
                        onRetry: () =>
                          mode === "learn"
                            ? setScenarioAttempt((current) => current + 1)
                            : setSessionAttempt((current) => current + 1),
                      }
                    : undefined
                }
              >
                <SessionList
                  mode={mode}
                  sessions={listForMode}
                  selectedSessionId={session?.id ?? null}
                  onSelect={(picked) => nav.openListItem(picked.id)}
                  adviceSelection={adviceSelection}
                  onToggleAdvice={handleToggleAdvice}
                />
              </AsyncView>
              <AdviceExportTriggerBar count={adviceSessions.length} onExport={() => setAdviceDialogOpen(true)} />
            </div>
            )}
            {/* Outside the list: the sidebar's "Copy advice bundle" opens it
                too, when there is no list column. */}
            <AdviceExportDialog
              sessions={adviceSessions}
              open={adviceDialogOpen}
              onClose={() => setAdviceDialogOpen(false)}
              copyToClipboard={host.copyToClipboard}
              productName={productProfile?.displayName}
            />

            <div style={centerColumnStyle(layout, listColumn, fullWidthView, hideRightColumn)}>
              {mode === "analyze" &&
                (layout === "narrow" ? (
                  <label className="view-select">
                    <span className="text-muted">View</span>
                    <select
                      className="input"
                      value={centerView}
                      onChange={(event) => nav.setCenterView(event.target.value as CenterView)}
                    >
                      {centerViewOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <SegmentedControl
                    name="center-view"
                    options={centerViewOptions}
                    value={centerView}
                    onChange={nav.setCenterView}
                    className="center-view-seg"
                  />
                ))}
              {mode === "learn" && <SimulationBar simulation={simulation} />}
              <div className={mode === "analyze" ? "analyze-center-body" : undefined}>
              {showSavings ? (
                savingsTab
              ) : showDashboard ? (
                <Dashboard features={features} savings={savingsInDashboard ? savingsTab : undefined} />
              ) : mode === "analyze" && centerView === "rollup" ? (
                <AllSessionsRollup onOpenSession={nav.openSessionAudit} key={activeProviderId} />
              ) : mode === "analyze" && centerView === "session-audit" ? (
                <SessionToolAudit open={routeSession} onShowAllSessions={() => nav.setCenterView("rollup")} />
              ) : (
                <SessionTurns
                  open={routeSession}
                  view={turnsView}
                  layout={layout}
                  listColumn={listColumn}
                  pane={rightColumn}
                  {...(replay.tableReplay ? { replay: replay.tableReplay } : {})}
                  comparing={replay.compareShown ? <ReplayCompare replay={replay} /> : undefined}
                  headControls={<ReplayControls replay={replay} />}
                  beforeTable={<ReplayStrip replay={replay} />}
                  footer={sessionIsSimulated && <SimulationSources simulation={simulation} />}
                />
              )}
              </div>
            </div>

            {layout === "wide" && (
              <div style={hideRightColumn ? { display: "none" } : undefined}>{rightColumn}</div>
            )}
          </div>
        )}
      </div>
    </main>
  );
  // Features reach the route through this provider, never the source itself.
  return <RouteProvider control={route}>{page}</RouteProvider>;
}
