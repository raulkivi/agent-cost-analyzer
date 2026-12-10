// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Session } from "@agent-cost-analyzer/domain";
import { useApiClient } from "../../api-client/api-context.js";
import { InspectorsView } from "./InspectorsView.js";
import { shownInspector } from "./inspectors-model.js";
import { useInspectorsRoute } from "./use-inspectors-route.js";

export interface InspectorsProps {
  // The open session, which the shell loads once and shares.
  session: Session | null;
  // Stays in the shell: only the host can open a document in its editor.
  onOpenPromptInEditor?: ((text: string) => void) | undefined;
}

// The container of the turn and system prompt inspectors: shows the one the
// route names over the open session, and closes it through the route. The
// shell keeps the view underneath hidden while one is open (§3.5).
export function Inspectors({ session, onOpenPromptInEditor }: InspectorsProps) {
  const { inspector, turn, close } = useInspectorsRoute();
  const api = useApiClient();
  const shown = shownInspector(inspector, session);
  if (shown === null || session === null) return null;
  return <InspectorsView inspector={shown} session={session} turnIndex={turn} onClose={close} onOpenPromptInEditor={onOpenPromptInEditor} api={api} />;
}
