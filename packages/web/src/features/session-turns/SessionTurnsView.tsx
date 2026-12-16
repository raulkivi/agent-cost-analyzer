// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useMemo, type ReactNode } from "react";
import type { Session, SessionReplay, Turn } from "@agent-cost-analyzer/domain";
import { BetweenTurnsNote } from "../../components/BetweenTurnsNote.js";
import { SessionKpiTiles } from "../../components/SessionKpiTiles.js";
import { TimelineScrubber } from "../../components/TimelineScrubber.js";
import { TurnMetrics } from "../../components/TurnMetrics.js";
import { TurnsTable } from "../../components/TurnsTable.js";
import { Drawer } from "../../components/ui/Drawer.js";
import type { Layout } from "../../lib/layout.js";
import { scrubberSeries } from "../../lib/scrubber-model.js";
import { hiddenTurnColumns, type TurnColumnId } from "../../lib/turn-columns.js";
import { SessionHead } from "./SessionHead.js";

export interface SessionTurnsViewProps {
  session: Session;
  layout: Layout;
  simulated: boolean;
  creditsKnown: boolean;
  turn: number;
  selectedTurn: Turn | null;
  onSelectTurn(turn: number): void;
  // The chosen columns, and those the table shows at this width.
  columns: TurnColumnId[];
  visibleColumns: TurnColumnId[];
  onColumnsChange(columns: TurnColumnId[]): void;
  drawerShown: boolean;
  onOpenDetails(): void;
  onToggleDetails(): void;
  onCloseDetails(): void;
  // The right column's pane, shown in the details drawer below the wide layout.
  pane: ReactNode;
  // What other features put in the view (see SessionTurnsProps).
  replay?: SessionReplay;
  comparing?: ReactNode;
  headControls?: ReactNode;
  beforeTable?: ReactNode;
  footer?: ReactNode;
}

// The open session's turns: the head, the table (or what replaces it), the
// details drawer and the timeline. Props only (§3.5 Layout).
export function SessionTurnsView(props: SessionTurnsViewProps) {
  const { session, layout, turn, selectedTurn, visibleColumns, replay, comparing } = props;
  const replayed = replay ? { replay } : {};
  // Each turn's cost on the session's one basis, for the timeline strip.
  const series = useMemo(() => scrubberSeries(session.turns), [session.turns]);
  return (
    <>
      <SessionHead
        session={session}
        simulated={props.simulated}
        creditsKnown={props.creditsKnown}
        controls={props.headControls}
        columnChooser={
          layout !== "narrow" && comparing === undefined
            ? { visible: props.columns, onChange: props.onColumnsChange, simulated: props.simulated, replayed: replay !== undefined }
            : undefined
        }
        details={layout !== "wide" ? { expanded: props.drawerShown, onToggle: props.onToggleDetails } : undefined}
      />
      {layout === "narrow" && (
        <SessionKpiTiles turns={session.turns} subagentSpend={session.subagentSpend} betweenTurnsSpend={session.betweenTurnsSpend} />
      )}
      {session.betweenTurnsSpend && <BetweenTurnsNote spend={session.betweenTurnsSpend} />}
      {props.beforeTable}
      {comparing !== undefined ? (
        comparing
      ) : (
        /* The table scrolls inside its column at every width, so
           it never pushes the page past the panel (step 10.11). */
        <div className="table-scroll">
          <TurnsTable
            turns={session.turns}
            selectedTurnIndex={turn}
            onSelectTurn={props.onSelectTurn}
            onOpenTurn={layout === "wide" ? undefined : props.onOpenDetails}
            columns={visibleColumns}
            {...(session.betweenTurnsSpend ? { betweenTurnsSpend: session.betweenTurnsSpend } : {})}
            {...replayed}
          />
        </div>
      )}
      {props.drawerShown && selectedTurn && (
        <Drawer
          title={`Turn ${selectedTurn.index} details`}
          placement={layout === "narrow" ? "inline" : "side"}
          onClose={props.onCloseDetails}
        >
          {layout === "narrow" && (
            <TurnMetrics turns={session.turns} turnIndex={turn} columns={hiddenTurnColumns(visibleColumns)} {...replayed} />
          )}
          {props.pane}
        </Drawer>
      )}
      {props.footer}
      <div className="mt-4">
        <TimelineScrubber series={series} selectedTurnIndex={turn} onSelectTurn={props.onSelectTurn} />
      </div>
    </>
  );
}
