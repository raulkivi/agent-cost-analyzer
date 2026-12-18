// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { BetweenTurnsSpend } from "@agent-cost-analyzer/domain";
import { betweenTurnsNote } from "@agent-cost-analyzer/ui-kit/lib/between-turns-text";

// Under the session's head: why the session total is larger than the sum of
// the turns shown. The reason is the data's own text.
export function BetweenTurnsNote({ spend }: { spend: BetweenTurnsSpend }) {
  return (
    <p role="note" className="between-turns-note text-muted text-xs">
      {betweenTurnsNote(spend)}
    </p>
  );
}
