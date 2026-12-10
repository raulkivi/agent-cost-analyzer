// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { SessionAuditPanel } from "../../components/SessionAuditPanel.js";
import type { RouteSession } from "../../state/use-route-session.js";
import { NoSessionToAudit } from "./NoSessionToAudit.js";
import { useSessionAuditLoader } from "./use-session-audit-loader.js";
import { useSessionToolAuditRoute } from "./use-session-tool-audit-route.js";

export interface SessionToolAuditProps {
  // The shell's open session; the audit is of this one.
  open: RouteSession;
  // The empty state's next step: the shell switches to the cross-session
  // audit, which is another feature.
  onShowAllSessions(): void;
}

// The session tool audit view: the panel for the open session, with its
// turn selection and inspector links on the route and its data over the
// provided API client.
export function SessionToolAudit({ open, onShowAllSessions }: SessionToolAuditProps) {
  const { turn, selectTurn, inspectTurn } = useSessionToolAuditRoute();
  const loadAudit = useSessionAuditLoader();
  const { session } = open;
  if (!session) return <NoSessionToAudit />;
  return (
    <SessionAuditPanel
      sessionId={session.id}
      selectedTurnIndex={turn}
      onSelectTurn={selectTurn}
      onInspectTurn={inspectTurn}
      loadAudit={loadAudit}
      onShowAllSessions={onShowAllSessions}
    />
  );
}
