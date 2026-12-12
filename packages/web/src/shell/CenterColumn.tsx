// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useId, type ReactNode } from "react";
import type { RouteSession } from "../state/use-route-session.js";
import { AllSessionsRollup } from "../features/all-sessions-rollup/index.js";
import { Dashboard } from "../features/dashboard/index.js";
import { SimulationBar, SimulationSources, type SimulationModel } from "../features/learn-simulation/index.js";
import { ReplayCompare, ReplayControls, ReplayStrip, type ReplayController } from "../features/replay/index.js";
import { SavingsFeature } from "../features/savings/index.js";
import { SessionToolAudit } from "../features/session-tool-audit/index.js";
import { SessionTurns, type SessionTurnsView } from "../features/session-turns/index.js";
import { tabPanelProps } from "../components/ui/Tabs.js";
import { CenterViewSelect } from "./CenterViewSelect.js";
import { centerColumnStyle, type ShellLayout } from "./shell-layout.js";
import type { ShellBootstrap } from "./use-shell-bootstrap.js";

export interface CenterColumnProps {
  shell: Pick<ShellBootstrap, "nav" | "features" | "logProviders">;
  frame: ShellLayout;
  // The session or scenario the route names, loaded once by the shell.
  open: RouteSession;
  turnsView: SessionTurnsView;
  // The right column's content, for the turns view's drawer.
  pane: ReactNode;
  replay: ReplayController;
  simulation: SimulationModel;
  // Whether the open scenario is simulated (isSimulatedScenario).
  simulated: boolean;
}

// The center column: Analyze's view switch or Learn's simulation bar, then
// the view the route names. The shell composes each feature into the slots
// of another here, so no feature imports another.
export function CenterColumn({ shell, frame, open, turnsView, pane, replay, simulation, simulated }: CenterColumnProps) {
  const { nav, features } = shell;
  const { mode, centerView } = nav.view;
  const { layout, listColumn, centerBody } = frame;
  const savingsTab = savingsTabFor(shell);
  const idBase = useId();
  // The panel only exists where the tablist does: not in Learn, not at narrow widths (a select).
  const panel = mode === "analyze" && layout !== "narrow" ? tabPanelProps(idBase, centerView) : undefined;
  return (
    <div style={centerColumnStyle(layout, listColumn, frame.fullWidthView, frame.hideRightColumn)}>
      {mode === "analyze" && <CenterViewSelect idBase={idBase} layout={layout} options={frame.centerViewOptions} value={centerView} onChange={nav.setCenterView} />}
      {mode === "learn" && <SimulationBar simulation={simulation} />}
      <div className={mode === "analyze" ? "analyze-center-body" : undefined} {...panel}>
        {centerBody === "savings" ? (
          savingsTab
        ) : centerBody === "dashboard" ? (
          <Dashboard features={features} savings={frame.savingsInDashboard ? savingsTab : undefined} />
        ) : centerBody === "rollup" ? (
          <AllSessionsRollup onOpenSession={nav.openSessionAudit} key={shell.logProviders.activeProviderId} />
        ) : centerBody === "session-audit" ? (
          <SessionToolAudit open={open} onShowAllSessions={() => nav.setCenterView("rollup")} />
        ) : (
          <SessionTurns
            open={open}
            view={turnsView}
            layout={layout}
            listColumn={listColumn}
            pane={pane}
            {...(replay.tableReplay ? { replay: replay.tableReplay } : {})}
            comparing={replay.compareShown ? <ReplayCompare replay={replay} /> : undefined}
            headControls={<ReplayControls replay={replay} />}
            beforeTable={<ReplayStrip replay={replay} />}
            footer={simulated && <SimulationSources simulation={simulation} />}
          />
        )}
      </div>
    </div>
  );
}

// The Savings tab: the extension's own view, or the standalone dashboard's.
function savingsTabFor({ nav, features, logProviders }: CenterColumnProps["shell"]): ReactNode {
  if (!features.savingsReport || nav.view.mode !== "analyze") return undefined;
  const extensionScope = !features.crossProviderInsights;
  return (
    <SavingsFeature
      providers={logProviders.providers.map((provider) => ({ id: provider.id, label: provider.label }))}
      copilotOnly={extensionScope}
      openSessionLabel={extensionScope ? "Open session" : "Open in Analyze"}
      onOpenSession={(ref) => nav.openSession(features.providerSelect ? ref.providerId : nav.provider, ref.sessionId)}
    />
  );
}
