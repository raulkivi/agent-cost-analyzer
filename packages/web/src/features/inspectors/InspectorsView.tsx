// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Session } from "@agent-cost-analyzer/domain";
import { SystemPromptInspector } from "../../components/SystemPromptInspector.js";
import { TurnInspector } from "../../components/TurnInspector.js";
import type { InspectorApi } from "../../api-client/api-client.js";

export interface InspectorsViewProps {
  inspector: "turn" | "prompt";
  session: Session;
  turnIndex: number;
  onClose: () => void;
  onOpenPromptInEditor?: ((text: string) => void) | undefined;
  // The two lookups, from the API client (stable between renders).
  api: InspectorApi;
}

// Props only: the full-page inspector the route opens, over the shared components.
export function InspectorsView({ inspector, session, turnIndex, onClose, onOpenPromptInEditor, api }: InspectorsViewProps) {
  if (inspector === "prompt") {
    return (
      <SystemPromptInspector
        sessionId={session.id}
        sessionTitle={session.title}
        model={session.model}
        providerId={session.providerId}
        onClose={onClose}
        onOpenInEditor={onOpenPromptInEditor}
        loadPromptText={api.getSystemPromptText}
      />
    );
  }
  const turn = session.turns[turnIndex];
  return (
    <TurnInspector
      sessionId={session.id}
      turnIndex={turnIndex}
      sessionTitle={session.title}
      triggeredEvent={turn?.triggeredEvent}
      turn={turn}
      usageDataAvailable={session.usageDataAvailable}
      onClose={onClose}
      loadTurnDetail={api.getTurnDetail}
    />
  );
}
