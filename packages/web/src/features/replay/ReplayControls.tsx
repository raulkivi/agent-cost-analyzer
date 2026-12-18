// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { ReplayOnPicker } from "../../components/replay/ReplayOnPicker.js";
import type { ReplayController } from "./use-replay.js";

// The session head's replay controls (the session turns feature's
// `headControls` slot): the Replay on picker and the Compare models toggle.
export function ReplayControls({ replay }: { replay: ReplayController }) {
  const { session, profiles, shown, unavailableReason } = replay;
  if (!shown || !session) return null;
  return (
    <div className="replay-controls">
      <ReplayOnPicker
        profiles={profiles}
        value={replay.model}
        sessionModel={session.model}
        onChange={replay.setModel}
        {...(unavailableReason ? { unavailableReason } : {})}
      />
      {replay.retiredNote && (
        <span role="status" className="text-muted replay-on-reason">
          {replay.retiredNote}
        </span>
      )}
      {!unavailableReason && (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          aria-pressed={replay.compareOpen}
          onClick={() => replay.setCompareOpen(!replay.compareOpen)}
        >
          Compare models
        </button>
      )}
    </div>
  );
}
