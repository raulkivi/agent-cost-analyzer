// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { AuditRollupPanel } from "../../components/AuditRollupPanel.js";
import { useAllSessionsRollupRoute } from "./use-all-sessions-rollup-route.js";
import { useRollupLoader } from "./use-rollup-loader.js";

export interface AllSessionsRollupProps {
  // A row's session: the shell opens its audit, which is another feature.
  onOpenSession: (sessionId: string) => void;
}

// The cross-session tool-call audit: its date range lives in the route, its
// data comes from the provided API client.
export function AllSessionsRollup({ onOpenSession }: AllSessionsRollupProps) {
  const { range, change } = useAllSessionsRollupRoute();
  const loadRollup = useRollupLoader();
  return <AuditRollupPanel range={range} onRangeChange={change} loadRollup={loadRollup} onOpenSession={onOpenSession} />;
}
