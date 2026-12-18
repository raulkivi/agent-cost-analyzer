// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Harness, Session } from "@agent-cost-analyzer/domain";

// The one place a harness gets its display name.
export const HARNESS_LABELS: Record<Harness, string> = {
  "vscode-local": "VS Code Copilot Chat",
  "copilot-agent-host": "Copilot Agent Host",
  "claude-code": "Claude Code",
};

export interface HarnessTag {
  text: string;
  title: string;
}

// The tag a scenario limited to one harness carries; none for the rest.
export function onlyHarnessTag(session: Pick<Session, "onlyHarness">): HarnessTag | undefined {
  if (session.onlyHarness === undefined) return undefined;
  const text = HARNESS_LABELS[session.onlyHarness];
  return { text, title: `Applies to ${text} only` };
}
