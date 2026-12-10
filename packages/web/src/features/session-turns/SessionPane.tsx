// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ReactNode } from "react";
import type { Session, Turn } from "@agent-cost-analyzer/domain";
import { isSimulatedScenario, shownPane, toolCallsAvailable } from "./session-turns-model.js";
import { SessionPaneView } from "./SessionPaneView.js";
import { useSessionTurnsRoute } from "./use-session-turns-route.js";

export interface SessionPaneProps {
  // The session or scenario the route names, once loaded.
  session: Session | null;
  // Learn: whether the Vendors tab is offered (the product simulates vendors).
  vendorsTab: boolean;
  // Learn's Vendors panel, shown on that tab once the scenario is known to
  // be simulated. The shell builds it until Learn has a feature of its own.
  vendors?: ReactNode;
  // Shown under the selected turn's explanation: the replay's note in
  // Analyze, the vendor differences in Learn. Composed by the shell, so this
  // feature imports neither.
  turnNote?: (turn: Turn) => ReactNode;
}

// The container of the right column (and of the details drawer's content):
// the selected turn's explanation, the system prompt and the tools. It reads
// the turn and pane from the route and writes them back there.
export function SessionPane({ session, vendorsTab, vendors, turnNote }: SessionPaneProps) {
  const { mode, turn, pane, setPane, openInspector } = useSessionTurnsRoute();
  const selectedTurn = session?.turns[turn] ?? null;
  return (
    <SessionPaneView
      mode={mode}
      pane={shownPane(mode, pane, isSimulatedScenario(mode, session))}
      onPaneChange={setPane}
      vendorsTab={vendorsTab}
      session={session}
      turn={selectedTurn}
      toolCallsAvailable={toolCallsAvailable(session, selectedTurn)}
      onOpenInspector={openInspector}
      vendors={vendors}
      turnNote={selectedTurn && turnNote ? turnNote(selectedTurn) : undefined}
    />
  );
}
