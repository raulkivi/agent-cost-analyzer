// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ReactNode } from "react";
import type { SessionReplay } from "@agent-cost-analyzer/domain";
import type { Layout } from "../../lib/layout.js";
import { turnColumnsFor } from "../../lib/turn-columns.js";
import type { RouteSession } from "../../state/use-route-session.js";
import { allAiCreditsKnown, isSimulatedScenario } from "./session-turns-model.js";
import { NoSessionNote, SessionLoadView } from "./SessionTurnsStates.js";
import { SessionTurnsView } from "./SessionTurnsView.js";
import type { SessionTurnsView as ViewState } from "./use-session-turns-view.js";
import { useSessionTurnsRoute } from "./use-session-turns-route.js";

export interface SessionTurnsProps {
  // The session or scenario the route names. The shell loads it once
  // (state/use-route-session.ts, over the API client), because the session
  // list, the inspectors, the replay and the advice export share it.
  open: RouteSession;
  // The view's own state (useSessionTurnsView), held by the shell.
  view: ViewState;
  layout: Layout;
  // Whether a session list sits beside the view; else the side bar has it.
  listColumn: boolean;
  // The right column's content (SessionPane), for the details drawer.
  pane: ReactNode;
  // What the replay feature puts in the view, composed by the shell: the
  // ready replay the table shows, Compare models in place of the table (it
  // also hides the column chooser), controls in the head, and its strip and
  // summary above the table.
  replay?: SessionReplay;
  comparing?: ReactNode;
  headControls?: ReactNode;
  beforeTable?: ReactNode;
  // Below the table, e.g. a simulated scenario's sources.
  footer?: ReactNode;
}

// The container of the session turns view: reads the turn from the route,
// derives what the view shows from the open session and the width, and
// picks the presentation for the load state. Nothing visual of its own.
export function SessionTurns({ open, view, layout, listColumn, pane, replay, comparing, headControls, beforeTable, footer }: SessionTurnsProps) {
  const { mode, turn, selectTurn } = useSessionTurnsRoute();
  const { session, load, retry } = open;
  if (load.status !== "idle") return <SessionLoadView load={load} onRetry={retry} />;
  if (!session) return <NoSessionNote mode={mode} listColumn={listColumn} />;

  const selectedTurn = session.turns[turn] ?? null;
  return (
    <SessionTurnsView
      session={session}
      layout={layout}
      simulated={isSimulatedScenario(mode, session)}
      creditsKnown={allAiCreditsKnown(session)}
      turn={turn}
      selectedTurn={selectedTurn}
      onSelectTurn={selectTurn}
      columns={view.columns}
      visibleColumns={turnColumnsFor(layout, view.columns)}
      onColumnsChange={view.setColumns}
      drawerShown={layout !== "wide" && view.detailsOpen && selectedTurn !== null}
      onOpenDetails={view.openDetails}
      onToggleDetails={view.toggleDetails}
      onCloseDetails={view.closeDetails}
      pane={pane}
      {...(replay ? { replay } : {})}
      comparing={comparing}
      headControls={headControls}
      beforeTable={beforeTable}
      footer={footer}
    />
  );
}
