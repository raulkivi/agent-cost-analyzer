// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useState } from "react";
import type { Session } from "@agent-cost-analyzer/domain";

// The sessions picked in the list for the advice bundle, and its dialog.
export interface AdviceSelection {
  selected: Set<string>;
  dialogOpen: boolean;
  toggle(session: Session): void;
  // The host's "Copy advice bundle": this session alone, with the dialog open.
  exportOne(sessionId: string): void;
  openDialog(): void;
  closeDialog(): void;
  // Transient state that belongs to the mode being left.
  clear(): void;
}

export function useAdviceSelection(): AdviceSelection {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialogOpen, setDialogOpen] = useState(false);
  return {
    selected,
    dialogOpen,
    toggle(session) {
      setSelected((current) => {
        const next = new Set(current);
        if (next.has(session.id)) {
          next.delete(session.id);
        } else {
          next.add(session.id);
        }
        return next;
      });
    },
    exportOne(sessionId) {
      setSelected(new Set([sessionId]));
      setDialogOpen(true);
    },
    openDialog: () => setDialogOpen(true),
    closeDialog: () => setDialogOpen(false),
    clear() {
      setSelected(new Set());
      setDialogOpen(false);
    },
  };
}

// The selected sessions of the list, in its order. The open one is the fully
// fetched session (with turns/systemPrompt/toolInventory) in place of its
// lightweight list summary: fetchSessions() only returns per-session
// summaries, so the advice bundle would otherwise report an empty turn
// history for Analyze-mode sessions.
export function adviceSessionsOf(list: readonly Session[], selected: Set<string>, open: Session | null): Session[] {
  return list.filter((candidate) => selected.has(candidate.id)).map((candidate) => (open?.id === candidate.id ? open : candidate));
}
