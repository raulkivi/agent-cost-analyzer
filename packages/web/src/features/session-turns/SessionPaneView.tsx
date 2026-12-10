// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ReactNode } from "react";
import type { Session, Turn } from "@agent-cost-analyzer/domain";
import { ExplanationPanel } from "../../components/ExplanationPanel.js";
import { SystemPromptBreakdown } from "../../components/SystemPromptBreakdown.js";
import { ToolInventoryPanel } from "../../components/ToolInventoryPanel.js";
import { SegmentedControl } from "../../components/ui/SegmentedControl.js";
import { eventLogUnavailableReason } from "../../lib/agent-host-unavailable.js";
import type { Mode, RightTab } from "../../routes/shell-view.js";
import { showsExplanation } from "./session-turns-model.js";

const RIGHT_TAB_OPTIONS = [
  { value: "explanation", label: "Explanation" },
  { value: "system-prompt", label: "System prompt" },
  { value: "tools", label: "Tools" },
] as const;

// Learn mode's right column when the product simulates vendors (13.8).
const LEARN_RIGHT_TAB_OPTIONS = [
  { value: "explanation", label: "Explanation" },
  { value: "vendors", label: "Vendors" },
] as const;

export interface SessionPaneViewProps {
  mode: Mode;
  // The pane on screen (shownPane).
  pane: RightTab;
  onPaneChange(pane: RightTab): void;
  // Learn: whether the Vendors tab is offered.
  vendorsTab: boolean;
  session: Session | null;
  turn: Turn | null;
  toolCallsAvailable: boolean;
  onOpenInspector(inspector: "turn" | "prompt"): void;
  // Learn's Vendors panel, and the note under the explanation (see SessionPaneProps).
  vendors?: ReactNode;
  turnNote?: ReactNode;
}

// The right column: the tabs and their panels. Props only.
export function SessionPaneView({ mode, pane, onPaneChange, vendorsTab, session, turn, toolCallsAvailable, onOpenInspector, vendors, turnNote }: SessionPaneViewProps) {
  const explanation = showsExplanation(mode, pane);
  return (
    <>
      {mode === "analyze" ? (
        <SegmentedControl name="right-tab" options={RIGHT_TAB_OPTIONS} value={pane} onChange={onPaneChange} className="right-tab-seg" />
      ) : vendorsTab ? (
        <SegmentedControl
          name="learn-right-tab"
          options={LEARN_RIGHT_TAB_OPTIONS}
          value={pane === "vendors" ? "vendors" : "explanation"}
          onChange={onPaneChange}
          className="right-tab-seg"
        />
      ) : (
        <h6 className="panel-heading">Explanation</h6>
      )}
      <div className="mt-2">
        {mode === "learn" && pane === "vendors" && vendors}
        {explanation && (
          <ExplanationPanel
            turn={turn}
            mode={mode}
            toolCallsAvailable={toolCallsAvailable}
            eventLogUnavailableReason={eventLogUnavailableReason(session)}
            onOpenTurnInspector={mode === "analyze" && session ? () => onOpenInspector("turn") : undefined}
          />
        )}
        {explanation && turnNote}
        {mode === "analyze" && pane === "system-prompt" && (
          <SystemPromptBreakdown
            components={session?.systemPrompt ?? []}
            providerId={session?.providerId}
            unavailableReason={eventLogUnavailableReason(session)}
            eventLogRead={session?.copilotEventLog?.status === "read"}
            note={session?.systemPromptNote}
            onOpenInspector={session ? () => onOpenInspector("prompt") : undefined}
          />
        )}
        {mode === "analyze" && pane === "tools" && (
          <ToolInventoryPanel entries={session?.toolInventory ?? []} copilotHarness={session?.copilotHarness} />
        )}
      </div>
    </>
  );
}
