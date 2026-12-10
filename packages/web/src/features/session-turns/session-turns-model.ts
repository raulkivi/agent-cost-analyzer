// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Session, Turn } from "@agent-cost-analyzer/domain";
import type { Mode, RightTab } from "../../routes/shell-view.js";

// What the turns view and its pane derive from the open session and the
// route. Pure, so the rules are tested without rendering.

// A Learn scenario replayed on a vendor's model (step 13.6).
export function isSimulatedScenario(mode: Mode, session: Session | null): boolean {
  return mode === "learn" && session !== null && session.turns.some((turn) => turn.simulation);
}

// The header's sparkline draws every turn with known AI Credits and breaks at
// the unknown ones; only a session with no known turn shows "unavailable".
export function anyAiCreditsKnown(session: Session): boolean {
  return session.turns.some((turn) => turn.usage.costAiCredits.known);
}

// toolInventory only comes from a parsed main.jsonl; a turn's toolCalls
// come independently from SQLite session_files, so either source having
// data means tool-call detail is available for the selected turn.
export function toolCallsAvailable(session: Session | null, turn: Turn | null): boolean {
  return (turn?.toolCalls.length ?? 0) > 0 || (session?.toolInventory?.length ?? 0) > 0;
}

// The pane on screen: Vendors shows once the scenario is known to be
// simulated, so until then (or when it is not) the explanation shows.
export function shownPane(mode: Mode, pane: RightTab, simulated: boolean): RightTab {
  return mode === "learn" && pane === "vendors" && !simulated ? "explanation" : pane;
}

// Whether the pane shows the selected turn's explanation.
export function showsExplanation(mode: Mode, pane: RightTab): boolean {
  return mode === "analyze" ? pane === "explanation" : pane !== "vendors";
}
