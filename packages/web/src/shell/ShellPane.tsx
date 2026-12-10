// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Session } from "@agent-cost-analyzer/domain";
import type { Mode } from "../routes/shell-view.js";
import { VendorDifferences, VendorsPanel, type VendorComparison } from "../features/learn-simulation/index.js";
import { ReplayTurnNote, type ReplayController } from "../features/replay/index.js";
import { SessionPane } from "../features/session-turns/index.js";

export interface ShellPaneProps {
  mode: Mode;
  session: Session | null;
  // Whether the product simulates vendors: Learn's Vendors tab.
  vendorsTab: boolean;
  // Whether the open scenario is simulated (isSimulatedScenario).
  simulated: boolean;
  vendors: VendorComparison;
  replay: ReplayController;
}

// The right column (session turns' pane): beside the table at wide widths;
// in the turns view's drawer otherwise (§3.5 Layout). Learn's vendor
// simulation and the replay add their parts to it here.
export function ShellPane({ mode, session, vendorsTab, simulated, vendors, replay }: ShellPaneProps) {
  return (
    <SessionPane
      session={session}
      vendorsTab={vendorsTab}
      vendors={simulated && <VendorsPanel vendors={vendors} />}
      turnNote={(turn) =>
        mode === "analyze" ? <ReplayTurnNote turn={turn} replay={replay} /> : simulated && <VendorDifferences turn={turn} vendors={vendors} />
      }
    />
  );
}
