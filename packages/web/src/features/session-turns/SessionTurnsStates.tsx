// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { AsyncView } from "../../components/ui/AsyncView.js";
import type { Mode } from "../../routes/shell-view.js";
import type { SessionLoad } from "../../state/use-route-session.js";

// The turns view while the route's session loads, or when it failed (§3.5 States).
export function SessionLoadView({ load, onRetry }: { load: Exclude<SessionLoad, { status: "idle" }>; onRetry(): void }) {
  return (
    <AsyncView
      status={load.status}
      loadingText="Loading session…"
      skeleton="table"
      error={load.status === "error" ? { title: "Couldn't open this session", details: load.message, onRetry } : undefined}
    />
  );
}

// The turns view with nothing open: where to pick a session or scenario.
export function NoSessionNote({ mode, listColumn }: { mode: Mode; listColumn: boolean }) {
  return (
    <p className="text-muted text-sm">
      {listColumn
        ? `Select a ${mode === "learn" ? "scenario" : "session"} to view its turns.`
        : mode === "learn"
          ? "Pick a scenario in the Learn view in the side bar to see its turns."
          : "Pick a session in the Sessions view in the side bar to see its turns."}
    </p>
  );
}
