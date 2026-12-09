// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the selected session's tool audit.
// Must stay green through phases 2 and 3 (routes, feature split), so it
// asserts visible content only and reaches the view by user actions.
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Session, SessionAudit } from "@agent-cost-analyzer/domain";
import { makeSessionAudit } from "../test-support/audit-fixture.js";
import { makeTurn } from "../test-support/turn-fixture.js";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes, tableHeaders, tableRows, tileValues } from "./baseline-app.js";

const sessionSummary: Session = {
  id: "s-audit",
  mode: "analyze",
  title: "Bash failure audit",
  model: "example-model",
  usageDataAvailable: true,
  turns: [],
  turnCount: 2,
  costAiCredits: { known: false, reason: "not extracted" },
};
const session: Session = {
  ...sessionSummary,
  turns: [makeTurn({ index: 0, explanation: "first" }), makeTurn({ index: 1, explanation: "second" })],
  systemPrompt: [],
  toolInventory: [],
};

// The shared audit fixture has four calls, all with a known outcome; a fifth
// call has no recorded result, which the audit must report as unknown.
const base = makeSessionAudit({ sessionId: "s-audit" });
const audit: SessionAudit = {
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

const routes = standaloneBaselineRoutes({
  "/api/sessions": [sessionSummary],
  "/api/sessions/s-audit": session,
  "/api/sessions/s-audit/audit": audit,
});

async function openAudit() {
  const app = renderBaselineApp({ routes });
  await app.user.click(await screen.findByLabelText("Analyze"));
  await app.user.click(await screen.findByRole("button", { name: /Bash failure audit/ }));
  await screen.findByText("first");
  await app.user.click(screen.getByLabelText("Tool audit"));
  await screen.findByRole("group", { name: "Failure rate" });
  return app;
}

describe("baseline: session tool audit view", () => {
  afterEach(resetBaselineApp);

  it("asks for a session before it can show an audit", async () => {
    const { user } = renderBaselineApp({ routes });
    await user.click(await screen.findByLabelText("Analyze"));
    await screen.findByRole("button", { name: /Bash failure audit/ });

    await user.click(screen.getByLabelText("Tool audit"));

    expect(screen.getByText("Select a session to audit its tool calls.")).toBeInTheDocument();
  });

  it("shows the headline tiles with their notes", async () => {
    await openAudit();

    expect(
      tileValues(screen.getByRole("main"), ["Tool calls", "Failure rate", "Shell commands", "Retried commands", "Recovery rounds", "Output tokens in affected turns"]),
    ).toEqual({
      "Tool calls": "51 distinct tools",
      "Failure rate": "75%3 of 4 with a known outcome",
      "Shell commands": "54 programs",
      "Retried commands": "1same command re-run after a failure",
      "Recovery rounds": "3model rounds spent reacting to failures",
      "Output tokens in affected turns": "900+42K input incl. cache",
    });
  });

  it("says that one outcome is unknown instead of counting it as a success or failure", async () => {
    await openAudit();

    expect(screen.getByText("Outcome unknown for 1 of 5 tool calls: The log has no result for one call.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Unknown 1/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("lists the failed calls by default, with the outcome, exit code and evidence", async () => {
    await openAudit();

    const table = screen.getByRole("table", { name: "Tool calls" });
    expect(tableHeaders(table)).toEqual(["Turn", "Tool", "Command / input", "Outcome", "Exit", "Evidence"]);
    expect(tableRows(table)).toEqual([
      ["0", "Bash", "definitely-not-installed-tool --version", "✕Failed · Command not found", "127", "/bin/bash: line 1: definitely-not-installed-tool: command not found", "Inspect"],
      ["1", "Bash", "sleep 8", "⏸Interrupted · Timeout", "143", "Command timed out after 2s", "Inspect"],
      ["1", "Bash", "definitely-not-installed-tool --version", "✕Failed · Command not found", "127", "command not found", "Inspect"],
    ]);
  });

  it("shows the unknown call, with a dash for its exit code, once the Unknown filter is on", async () => {
    const { user } = await openAudit();

    await user.click(screen.getByRole("button", { name: /Unknown 1/ }));

    const rows = tableRows(screen.getByRole("table", { name: "Tool calls" }));
    expect(rows).toHaveLength(4);
    expect(rows.at(-1)).toEqual(["1", "Bash", "make", "?Unknown", "—", "", "Inspect"]);
  });

  it("counts each outcome on its filter chip", async () => {
    await openAudit();

    for (const [name, pressed] of [
      ["Succeeded 1", "false"],
      ["Failed 2", "true"],
      ["Interrupted 1", "true"],
      ["Denied 0", "true"],
      ["Unknown 1", "false"],
    ] as const) {
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", pressed);
    }
  });

  it("breaks failures down by category and shell program", async () => {
    await openAudit();

    const categories = screen.getByRole("group", { name: "Failures by category" });
    expect(within(categories).getByRole("button", { name: "Command not found 2: 2 Failed" })).toBeInTheDocument();
    expect(within(categories).getByRole("button", { name: "Timeout 1: 1 Failed" })).toBeInTheDocument();
    const programs = screen.getByRole("group", { name: "Shell calls by program" });
    expect(within(programs).getByRole("button", { name: "definitely-not-installed-tool 2: 0 Succeeded, 2 Failed" })).toBeInTheDocument();
    expect(within(programs).getByRole("button", { name: "ls 1: 1 Succeeded, 0 Failed" })).toBeInTheDocument();
    expect(within(programs).getByRole("button", { name: "make 1: 1 Succeeded, 0 Failed" })).toBeInTheDocument();
  });

  it("shows the outcomes per turn, with the unknown call in turn 1", async () => {
    await openAudit();

    const perTurn = screen.getByRole("group", { name: "Tool-call outcomes per turn" });
    expect(within(perTurn).getByRole("button", { name: "Turn 0: 1 succeeded, 1 failed" })).toBeInTheDocument();
    expect(within(perTurn).getByRole("button", { name: "Turn 1: 1 failed, 1 interrupted, 1 unknown" })).toBeInTheDocument();
  });

  it("lists the retried commands", async () => {
    await openAudit();

    const retries = screen.getByRole("list", { name: "Retried commands" });
    expect(within(retries).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "definitely-not-installed-tool --version — 2 attempts in turns 0, 1, never succeeded",
    ]);
  });
});
