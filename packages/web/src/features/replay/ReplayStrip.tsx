// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { ReplayStatus } from "../../components/replay/ReplayStatus.js";
import { ReplaySummaryPanel } from "../../components/replay/ReplaySummaryPanel.js";
import { ReplaySummaryStrip } from "../../components/replay/ReplaySummaryStrip.js";
import { replayVendorName } from "./replay-model.js";
import type { ReplayController } from "./use-replay.js";

// Above the turns table (the session turns feature's `beforeTable` slot): the
// summary strip, or the load's status while a replay is on its way, and the
// full summary panel once it is open.
export function ReplayStrip({ replay }: { replay: ReplayController }) {
  const { session, profiles, shown, ready, unavailableReason, load } = replay;
  const vendorName = ready ? replayVendorName(ready, profiles) : "";
  return (
    <>
      {shown && !unavailableReason && (
        ready ? (
          <ReplaySummaryStrip
            replay={ready}
            vendorName={vendorName}
            onOpenSummary={() => replay.setSummaryOpen(true)}
            onPricingChange={replay.setPricing}
          />
        ) : (
          <ReplayStatus
            status={load.status}
            {...(load.error !== undefined ? { error: load.error } : {})}
            {...(load.errorStatus !== undefined ? { errorStatus: load.errorStatus } : {})}
            model={replay.model}
            onCancel={() => {
              load.cancel();
              replay.setModel(null);
            }}
            onRetry={load.retry}
          />
        )
      )}
      {ready && replay.summaryOpen && session && (
        <ReplaySummaryPanel
          replay={ready}
          sessionTitle={session.title}
          vendorName={vendorName}
          onPricingChange={replay.setPricing}
          onClose={() => replay.setSummaryOpen(false)}
        />
      )}
    </>
  );
}
