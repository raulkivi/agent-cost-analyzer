// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useState } from "react";
import { ALL_TURN_COLUMNS, parseTurnColumns, type TurnColumnId } from "../../lib/turn-columns.js";
import { getViewStateStorage } from "../../state/current-view-state-storage.js";
import type { ViewStateStorage } from "../../state/view-state-storage.js";

// The view-state storage key for the turns table's chosen columns.
const TURN_COLUMNS_KEY = "turnColumns";

export interface SessionTurnsView {
  // The turns table's chosen columns, kept between visits (§3.5 Layout).
  columns: TurnColumnId[];
  setColumns(columns: TurnColumnId[]): void;
  // The right column's drawer (medium) or the turn details drawer (narrow).
  detailsOpen: boolean;
  openDetails(): void;
  toggleDetails(): void;
  closeDetails(): void;
}

// The turns view's own state: not in the route (route-grammar.md §8), and
// not shared with another feature. The shell calls this hook, not the
// container, because the state outlives the view: switching to another
// view and back keeps the columns and an open drawer, and switching mode
// closes the drawer (the shell's leaveMode).
export function useSessionTurnsView(storage: ViewStateStorage = getViewStateStorage()): SessionTurnsView {
  const [columns, setChosen] = useState<TurnColumnId[]>(() => parseTurnColumns(storage.get(TURN_COLUMNS_KEY)) ?? ALL_TURN_COLUMNS);
  const [detailsOpen, setDetailsOpen] = useState(false);
  return {
    columns,
    setColumns(next) {
      setChosen(next);
      storage.set(TURN_COLUMNS_KEY, next);
    },
    detailsOpen,
    openDetails: () => setDetailsOpen(true),
    toggleDetails: () => setDetailsOpen((current) => !current),
    closeDetails: () => setDetailsOpen(false),
  };
}
