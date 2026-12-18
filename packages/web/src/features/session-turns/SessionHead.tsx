// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ComponentProps, ReactNode } from "react";
import type { Session } from "@agent-cost-analyzer/domain";
import { AiCreditsSparkline } from "../../charts/AiCreditsSparkline.js";
import { ColumnChooser } from "../../components/ColumnChooser.js";
import { Tag } from "../../components/ui/Tag.js";
import { onlyHarnessTag } from "../../lib/harness-label.js";

export interface SessionHeadProps {
  session: Session;
  simulated: boolean;
  creditsKnown: boolean;
  // What another feature puts in the head, e.g. the replay's Replay on picker.
  controls?: ReactNode;
  // The column chooser, when there is a table to choose for.
  columnChooser?: ComponentProps<typeof ColumnChooser>;
  // The Details button, below the wide layout.
  details?: { expanded: boolean; onToggle(): void };
}

// The open session's title line: model, usage and AI Credits at a glance.
export function SessionHead({ session, simulated, creditsKnown, controls, columnChooser, details }: SessionHeadProps) {
  const harnessTag = onlyHarnessTag(session);
  return (
    <div className="session-head">
      <h3 className="truncate session-title">{session.title}</h3>
      <Tag variant="accent">{session.model}</Tag>
      {simulated && <Tag variant="outline">Simulated</Tag>}
      {harnessTag && <Tag variant="outline" title={harnessTag.title}>{harnessTag.text}</Tag>}
      <Tag variant={session.usageDataAvailable ? "accent" : "outline"}>
        {session.usageDataAvailable ? "usage: known" : "usage: unavailable"}
      </Tag>
      {creditsKnown ? (
        <AiCreditsSparkline turns={session.turns} />
      ) : (
        <span className="text-muted text-xs">AI Credits: unavailable</span>
      )}
      {controls}
      <div className="session-actions">
        {columnChooser && <ColumnChooser {...columnChooser} />}
        {details && (
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            aria-expanded={details.expanded}
            onClick={details.onToggle}
          >
            Details
          </button>
        )}
      </div>
    </div>
  );
}
