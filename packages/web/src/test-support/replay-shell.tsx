// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// What the shell composes for the replay (Ledger v2 phase 3, task 3.6): the
// replay feature's controller and one component per slot, handed to the
// session turns feature's slots. For the feature mounts of the baseline and
// the route tests; App.tsx does the same for real.
import type { VendorProfileSummary } from "@agent-cost-analyzer/domain";
import { ReplayCompare, ReplayControls, ReplayStrip, ReplayTurnNote, useReplay } from "../features/replay/index.js";
import { SessionPane, SessionTurns, useSessionTurnsView } from "../features/session-turns/index.js";
import { useRouteControl } from "../routes/route-context.js";
import type { RouteSession } from "../state/use-route-session.js";
import { memoryViewStateStorage } from "../state/view-state-storage.js";

const storage = memoryViewStateStorage();

export function ReplayInTurns({ open, profiles, enabled = true }: { open: RouteSession; profiles: VendorProfileSummary[]; enabled?: boolean }) {
  const control = useRouteControl();
  const view = useSessionTurnsView(storage);
  const replay = useReplay({ control, session: open.session, enabled, profiles });
  const pane = <SessionPane session={open.session} vendorsTab={false} turnNote={(turn) => <ReplayTurnNote turn={turn} replay={replay} />} />;
  return (
    <>
      <SessionTurns
        open={open}
        view={view}
        layout="wide"
        listColumn
        pane={pane}
        {...(replay.tableReplay ? { replay: replay.tableReplay } : {})}
        comparing={replay.compareShown ? <ReplayCompare replay={replay} /> : undefined}
        headControls={<ReplayControls replay={replay} />}
        beforeTable={<ReplayStrip replay={replay} />}
      />
      {pane}
    </>
  );
}
