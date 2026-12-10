// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// What the shell composes for Learn's vendor simulation (Ledger v2 phase 3,
// task 3.8b): the feature's two hooks and one component per place, handed to
// the session turns feature's slots. For the feature mounts of the baseline
// and the other tests; App.tsx does the same for real. It loads the open
// scenario itself, as the shell does, because the picked model decides which
// copy of the scenario is loaded.
import type { Session, VendorProfileSummary } from "@agent-cost-analyzer/domain";
import { SimulationBar, SimulationSources, VendorDifferences, VendorsPanel, useSimulationModel, useVendorComparison } from "../features/learn-simulation/index.js";
import { SessionPane, SessionTurns, isSimulatedScenario, useSessionTurnsView } from "../features/session-turns/index.js";
import { useRouteControl } from "../routes/route-context.js";
import { useRouteSession } from "../state/use-route-session.js";
import { memoryViewStateStorage, type ViewStateStorage } from "../state/view-state-storage.js";

export interface LearnSimulationShellProps {
  scenarios: readonly Session[];
  profiles: VendorProfileSummary[];
  // The Analyze sessions the default model is picked from.
  sessions?: { model: string }[];
  // features.vendorSimulation.
  enabled?: boolean;
  storage: ViewStateStorage;
}

const turnsStorage = memoryViewStateStorage();

export function LearnSimulationInTurns({ scenarios, profiles, sessions = [], enabled = true, storage }: LearnSimulationShellProps) {
  const control = useRouteControl();
  const view = useSessionTurnsView(turnsStorage);
  const simulation = useSimulationModel({ enabled, profiles, sessions, storage });
  const open = useRouteSession({
    route: control.route,
    providerReady: true,
    scenarios,
    simulationModelId: simulation.modelId,
    correct: control.correct,
    notice: () => undefined,
    onError: () => undefined,
  });
  const { session } = open;
  const simulated = isSimulatedScenario("learn", session);
  const vendors = useVendorComparison({ enabled, scenarioId: simulated && session ? session.id : null, profiles, storage });
  const pane = (
    <SessionPane
      session={session}
      vendorsTab={enabled}
      vendors={simulated && <VendorsPanel vendors={vendors} />}
      turnNote={(turn) => simulated && <VendorDifferences turn={turn} vendors={vendors} />}
    />
  );
  return (
    <>
      <SimulationBar simulation={simulation} />
      <SessionTurns open={open} view={view} layout="wide" listColumn pane={pane} footer={simulated && <SimulationSources simulation={simulation} />} />
      {pane}
    </>
  );
}
