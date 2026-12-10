// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The session tool audit baseline's fixture and expectations, shared by its
// two mounts: the whole App (baselines/session-tool-audit.baseline.test.tsx,
// phase 0) and the feature folder alone
// (features/session-tool-audit/session-tool-audit.baseline.test.tsx,
// phase 3). Both must show the same tiles, chips, rows and lists. No mounting
// here.
import { screen, within } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { expect } from "vitest";
import type { Session, SessionAudit } from "@agent-cost-analyzer/domain";
import { makeSessionAudit } from "./audit-fixture.js";
import { makeTurn } from "./turn-fixture.js";
import { tableHeaders, tableRows, tileValues } from "../baselines/baseline-app.js";

export const sessionSummary: Session = {
  id: "s-audit",
  mode: "analyze",
  title: "Bash failure audit",
  model: "example-model",
  usageDataAvailable: true,
  turns: [],
  turnCount: 2,
  costAiCredits: { known: false, reason: "not extracted" },
};
export const session: Session = {
  ...sessionSummary,
  turns: [makeTurn({ index: 0, explanation: "first" }), makeTurn({ index: 1, explanation: "second" })],
  systemPrompt: [],
  toolInventory: [],
};

// The shared audit fixture has four calls, all with a known outcome; a fifth
// call has no recorded result, which the audit must report as unknown.
const base = makeSessionAudit({ sessionId: "s-audit" });
export const audit: SessionAudit = {
  ...base,
  totals: { ...base.totals, toolCalls: 5, unknown: 1 },
  failureRate: 0.75,
  perTurn: [base.perTurn[0]!, { ...base.perTurn[1]!, unknown: 1 }],
  calls: [
    ...base.calls,
    { turnIndex: 1, call: { name: "Bash", kind: "shell", argsSummary: "make", shell: { command: "make", program: "make" }, outcome: { status: "unknown", reason: "The log has no result for this call." } } },
  ],
  byShellProgram: [...base.byShellProgram, { program: "make", calls: 1, failed: 0 }],
  outcomeCoverage: { known: 4, unknown: 1, unknownReasons: ["The log has no result for one call."] },
};

export const SESSION_TITLE = "Bash failure audit";

export function expectAskForSession(): void {
  expect(screen.getByText("Select a session to audit its tool calls.")).toBeInTheDocument();
}

export function expectHeadlineTiles(root: HTMLElement = screen.getByRole("main")): void {
  expect(
    tileValues(root, ["Tool calls", "Failure rate", "Shell commands", "Retried commands", "Recovery rounds", "Output tokens in affected turns"]),
  ).toEqual({
    "Tool calls": "51 distinct tools",
    "Failure rate": "75%3 of 4 with a known outcome",
    "Shell commands": "54 programs",
    "Retried commands": "1same command re-run after a failure",
    "Recovery rounds": "3model rounds spent reacting to failures",
    "Output tokens in affected turns": "900+42K input incl. cache",
  });
}

export function expectUnknownOutcomeNote(): void {
  expect(screen.getByText("Outcome unknown for 1 of 5 tool calls: The log has no result for one call.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Unknown 1/ })).toHaveAttribute("aria-pressed", "false");
}

export function expectFailedCallsByDefault(): void {
  const table = screen.getByRole("table", { name: "Tool calls" });
  expect(tableHeaders(table)).toEqual(["Turn", "Tool", "Command / input", "Outcome", "Exit", "Evidence"]);
  expect(tableRows(table)).toEqual([
    ["0", "Bash", "definitely-not-installed-tool --version", "✕Failed · Command not found", "127", "/bin/bash: line 1: definitely-not-installed-tool: command not found", "Inspect"],
    ["1", "Bash", "sleep 8", "⏸Interrupted · Timeout", "143", "Command timed out after 2s", "Inspect"],
    ["1", "Bash", "definitely-not-installed-tool --version", "✕Failed · Command not found", "127", "command not found", "Inspect"],
  ]);
}

export async function expectUnknownFilter(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole("button", { name: /Unknown 1/ }));

  const rows = tableRows(screen.getByRole("table", { name: "Tool calls" }));
  expect(rows).toHaveLength(4);
  expect(rows.at(-1)).toEqual(["1", "Bash", "make", "?Unknown", "—", "", "Inspect"]);
}

export function expectFilterChipCounts(): void {
  for (const [name, pressed] of [
    ["Succeeded 1", "false"],
    ["Failed 2", "true"],
    ["Interrupted 1", "true"],
    ["Denied 0", "true"],
    ["Unknown 1", "false"],
  ] as const) {
    expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", pressed);
  }
}

export function expectBreakdowns(): void {
  const categories = screen.getByRole("group", { name: "Failures by category" });
  expect(within(categories).getByRole("button", { name: "Command not found 2: 2 Failed" })).toBeInTheDocument();
  expect(within(categories).getByRole("button", { name: "Timeout 1: 1 Failed" })).toBeInTheDocument();
  const programs = screen.getByRole("group", { name: "Shell calls by program" });
  expect(within(programs).getByRole("button", { name: "definitely-not-installed-tool 2: 0 Succeeded, 2 Failed" })).toBeInTheDocument();
  expect(within(programs).getByRole("button", { name: "ls 1: 1 Succeeded, 0 Failed" })).toBeInTheDocument();
  expect(within(programs).getByRole("button", { name: "make 1: 1 Succeeded, 0 Failed" })).toBeInTheDocument();
}

export function expectPerTurnOutcomes(): void {
  const perTurn = screen.getByRole("group", { name: "Tool-call outcomes per turn" });
  expect(within(perTurn).getByRole("button", { name: "Turn 0: 1 succeeded, 1 failed" })).toBeInTheDocument();
  expect(within(perTurn).getByRole("button", { name: "Turn 1: 1 failed, 1 interrupted, 1 unknown" })).toBeInTheDocument();
}

export function expectRetriedCommands(): void {
  const retries = screen.getByRole("list", { name: "Retried commands" });
  expect(within(retries).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
    "definitely-not-installed-tool --version — 2 attempts in turns 0, 1, never succeeded",
  ]);
}
