// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The all-sessions rollup baseline's fixture and expectations, shared by its
// two mounts: the whole App (baselines/all-sessions-rollup.baseline.test.tsx,
// phase 0) and the feature folder alone
// (features/all-sessions-rollup/all-sessions-rollup.baseline.test.tsx,
// phase 3). Both must show the same heading, tiles, notes and tables. No
// mounting here.
import { screen, within } from "@testing-library/react";
import { expect } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { HOSTILE_LABEL, makeAuditRollup } from "./audit-fixture.js";
import { tableHeaders, tableRows, tileValues } from "../baselines/baseline-app.js";

export const sessionSummary: Session = {
  id: "a",
  mode: "analyze",
  title: "Fix the build",
  model: "example-model",
  usageDataAvailable: true,
  turns: [],
  turnCount: 1,
  costAiCredits: { known: false, reason: "not extracted" },
};

// Two sessions with outcomes, one whose provider could not read its tool calls.
export const rollup = makeAuditRollup({
  sessionCount: 3,
  sessionsWithUnknownToolCalls: 1,
  sessions: [
    { sessionId: "a", title: "Fix the build", startedAt: "2026-09-27T08:00:00.000Z", toolCalls: 6, failed: 3, unknown: 0 },
    { sessionId: "b", title: "Push release", startedAt: "2026-09-26T08:00:00.000Z", toolCalls: 4, failed: 1, unknown: 0 },
    { sessionId: "c", title: "Agent Host session", toolCalls: 2, failed: 0, unknown: 2 },
  ],
});

export function expectHeadingAndRangeChoices(): void {
  expect(screen.getByRole("heading", { name: "Tool-call audit across sessions" })).toBeInTheDocument();
  expect(screen.getByLabelText("30 days")).toBeChecked();
  for (const label of ["7 days", "90 days", "All time"]) {
    expect(screen.getByLabelText(label)).not.toBeChecked();
  }
}

export function expectHeadlineTiles(root: HTMLElement = screen.getByRole("main")): void {
  expect(tileValues(root, ["Sessions", "Tool calls", "Failure rate", "Most failing program"])).toEqual({
    Sessions: "3",
    "Tool calls": "10",
    "Failure rate": "40%4 of 10 with a known outcome",
    "Most failing program": "npm2 of 6 calls failed",
  });
}

export function expectUnknownSessionNote(): void {
  expect(screen.getByText("1 Agent Host session not included: no readable Copilot CLI event log.")).toBeInTheDocument();
}

export function expectSessionsWorstFirst(): void {
  const table = screen.getByRole("table", { name: "Sessions" });
  expect(tableHeaders(table)).toEqual(["Session", "Started", "Tool calls", "Failed", "Failure rate"]);
  expect(tableRows(table)).toEqual([
    ["Fix the build", "2026-09-27 08:00", "6", "3", "50%"],
    ["Push release", "2026-09-26 08:00", "4", "1", "25%"],
    ["Agent Host session", "—", "2", "0", "—"],
  ]);
}

export function expectTopFailingCommands(): void {
  const table = screen.getByRole("table", { name: "Top failing commands" });
  expect(tableHeaders(table)).toEqual(["Command", "Why", "Failures", "Sessions"]);
  expect(tableRows(table)).toEqual([
    ["npm run build", "Wrong directory", "2", "2"],
    ["git push", "Git state", "2", "1"],
  ]);
}

export function expectBreakdowns(): void {
  const categories = screen.getByRole("group", { name: "Failures by category" });
  expect(within(categories).getByRole("button", { name: "Wrong directory 2: 2 Failed" })).toBeInTheDocument();
  expect(within(categories).getByRole("button", { name: "Git state 2: 2 Failed" })).toBeInTheDocument();
  const programs = screen.getByRole("group", { name: "Shell calls by program" });
  expect(within(programs).getByRole("button", { name: "npm 6: 4 Succeeded, 2 Failed" })).toBeInTheDocument();
  expect(within(programs).getByRole("button", { name: "git 4: 2 Succeeded, 2 Failed" })).toBeInTheDocument();
  const days = screen.getByRole("group", { name: "Tool-call outcomes per day" });
  expect(within(days).getByRole("button", { name: "Day 09-26: 3 succeeded, 1 failed" })).toBeInTheDocument();
  expect(within(days).getByRole("button", { name: "Day 09-27: 3 succeeded, 2 failed, 1 interrupted" })).toBeInTheDocument();
}

export function expectSubagentFigures(root: HTMLElement = screen.getByRole("main")): void {
  expect(screen.getByRole("note")).toHaveTextContent("1 session has subagent runs the analyzer could not read. Their subagent calls are unknown, not 0.");
  expect(tileValues(root, ["Sessions with unread runs"])).toEqual({ "Sessions with unread runs": "1 of 2their main-agent calls are counted" });
  const table = screen.getByRole("table", { name: "Sessions" });
  expect(tableHeaders(table)).toContain("Subagent calls");
  expect(tableRows(table).map((row) => row.slice(0, 4))).toEqual([
    ["Fix the build", "2026-09-27 08:00", "6", "21 run unread"],
    [HOSTILE_LABEL, "2026-09-26 08:00", "4", "1"],
    ["A pi session", "2026-09-25 08:00", "1", "n/a"],
  ]);
}
