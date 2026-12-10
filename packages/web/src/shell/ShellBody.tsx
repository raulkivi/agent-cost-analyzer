// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ReactNode } from "react";
import type { Session } from "@agent-cost-analyzer/domain";
import { AdviceExportDialog } from "../components/AdviceExportDialog.js";
import { AdviceExportTriggerBar } from "../components/AdviceExportTriggerBar.js";
import { SessionList } from "../components/SessionList.js";
import { AsyncView } from "../components/ui/AsyncView.js";
import { Blueprint } from "../components/ui/Blueprint.js";
import type { HostCapabilities } from "../host/host-capabilities.js";
import type { Mode } from "../routes/shell-view.js";
import { EMPTY_STATES } from "./empty-states.js";
import { gridColumns, type ShellLayout } from "./shell-layout.js";
import { adviceSessionsOf, type AdviceSelection } from "./use-advice-selection.js";
import type { ShellBootstrap } from "./use-shell-bootstrap.js";
import type { ModeList } from "./use-shell-lists.js";

export interface ShellBodyProps {
  shell: Pick<ShellBootstrap, "nav" | "features" | "productProfile">;
  frame: ShellLayout;
  // While an inspector is open.
  hidden: boolean;
  // The mode's session or scenario list.
  list: ModeList;
  // The session or scenario the route names, once loaded.
  session: Session | null;
  advice: AdviceSelection;
  copyToClipboard: HostCapabilities["copyToClipboard"];
  center: ReactNode;
  // The right column's content.
  pane: ReactNode;
}

// Everything under the header: the list column, the center and the right
// column in the §3.5 grid, or the empty state when the mode's list is empty.
export function ShellBody({ shell, frame, hidden, list, session, advice, copyToClipboard, center, pane }: ShellBodyProps) {
  const { nav, features, productProfile } = shell;
  const { mode } = nav.view;
  const { layout, listColumn, fullWidthView, hideRightColumn } = frame;
  const items = list.load.status === "ready" ? list.load.items : [];
  // The dashboard reads every provider, so an empty active provider must
  // not hide it.
  const showEmptyState = list.load.status === "ready" && items.length === 0 && !fullWidthView;
  const adviceSessions = adviceSessionsOf(items, advice.selected, session);
  return (
    // Kept (hidden) while an inspector is open, so the control that opened
    // it is still there to take focus back when it closes (§3.5).
    <div hidden={hidden}>
      {showEmptyState ? (
        <EmptyList mode={mode} acrossProviders={features.crossProviderInsights} onOpenDashboard={() => nav.setCenterView("dashboard")} />
      ) : (
        <div className="app-grid" style={{ gridTemplateColumns: gridColumns(layout, listColumn) }}>
          {listColumn && (
            <div className="list-column" style={fullWidthView ? { display: "none" } : undefined}>
              <AsyncView
                status={list.load.status}
                loadingText={mode === "learn" ? "Loading scenarios…" : "Loading sessions…"}
                readyText={`${items.length} ${mode === "learn" ? "scenarios" : "sessions"} loaded.`}
                skeleton="list"
                error={
                  list.load.status === "error"
                    ? {
                        title: mode === "learn" ? "Couldn't load the Learn scenarios" : "Couldn't load the session list",
                        details: list.load.message,
                        onRetry: list.retry,
                      }
                    : undefined
                }
              >
                <SessionList
                  mode={mode}
                  sessions={items}
                  selectedSessionId={session?.id ?? null}
                  onSelect={(picked) => nav.openListItem(picked.id)}
                  adviceSelection={advice.selected}
                  onToggleAdvice={advice.toggle}
                />
              </AsyncView>
              <AdviceExportTriggerBar count={adviceSessions.length} onExport={advice.openDialog} />
            </div>
          )}
          {/* Outside the list: the sidebar's "Copy advice bundle" opens it
              too, when there is no list column. */}
          <AdviceExportDialog
            sessions={adviceSessions}
            open={advice.dialogOpen}
            onClose={advice.closeDialog}
            copyToClipboard={copyToClipboard}
            productName={productProfile?.displayName}
          />

          {center}

          {layout === "wide" && <div style={hideRightColumn ? { display: "none" } : undefined}>{pane}</div>}
        </div>
      )}
    </div>
  );
}

interface EmptyListProps {
  mode: Mode;
  acrossProviders: boolean;
  onOpenDashboard(): void;
}

// An empty list: what to do about it, and in Analyze the way to the
// dashboard, which reads every provider.
function EmptyList({ mode, acrossProviders, onOpenDashboard }: EmptyListProps) {
  return (
    <div className="empty-state-wrap">
      <Blueprint className="empty-state-card">
        <AsyncView
          status="empty"
          loadingText=""
          empty={{
            title: EMPTY_STATES[mode].title,
            body: EMPTY_STATES[mode].body,
            action:
              mode === "analyze"
                ? { label: acrossProviders ? "Open the dashboard across all providers" : "Open the dashboard", onClick: onOpenDashboard }
                : undefined,
          }}
        />
      </Blueprint>
    </div>
  );
}
