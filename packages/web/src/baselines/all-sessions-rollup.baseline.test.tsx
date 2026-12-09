// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the all-sessions tool-audit rollup.
// Must stay green through phases 2 and 3 (routes, feature split), so it
// asserts visible content only and reaches the view by user actions.
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AuditRollup, Session } from "@agent-cost-analyzer/domain";
import { HOSTILE_LABEL, makeAuditRollup, makeSessionAudit, makeSubagentRollup } from "../test-support/audit-fixture.js";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes, tableHeaders, tableRows, tileValues } from "./baseline-app.js";

const sessionSummary: Session = {
  id: "a",
  mode: "analyze",
  title: "Fix the build",
  model: "example-model",
  usageDataAvailable: true,
  turns: [],
  turnCount: 1,
  costAiCredits: { known: false, reason: "not extracted" },
};

// The rollup query carries a date range computed from "now"; the routes match
// the path without it, so the fixture does not depend on today's date.
async function openRollup(rollup: AuditRollup) {
  const app = renderBaselineApp({ routes: standaloneBaselineRoutes({ "/api/sessions": [sessionSummary], "/api/audit": rollup }) });
  await app.user.click(await screen.findByLabelText("Analyze"));
  await screen.findByRole("button", { name: /Fix the build/ });
  await app.user.click(screen.getByLabelText("All sessions"));
  await screen.findByRole("table", { name: "Sessions" });
  return app;
}

// Two sessions with outcomes, one whose provider could not read its tool calls.
const rollup = makeAuditRollup({
  sessionCount: 3,
  sessionsWithUnknownToolCalls: 1,
  sessions: [
    { sessionId: "a", title: "Fix the build", startedAt: "2026-09-27T08:00:00.000Z", toolCalls: 6, failed: 3, unknown: 0 },
    { sessionId: "b", title: "Push release", startedAt: "2026-09-26T08:00:00.000Z", toolCalls: 4, failed: 1, unknown: 0 },
    { sessionId: "c", title: "Agent Host session", toolCalls: 2, failed: 0, unknown: 2 },
  ],
});

describe("baseline: all-sessions rollup view", () => {
  afterEach(resetBaselineApp);

  it("shows the heading and the date range choices, with 30 days chosen", async () => {
    await openRollup(rollup);

    expect(screen.getByRole("heading", { name: "Tool-call audit across sessions" })).toBeInTheDocument();
    expect(screen.getByLabelText("30 days")).toBeChecked();
    for (const label of ["7 days", "90 days", "All time"]) {
      expect(screen.getByLabelText(label)).not.toBeChecked();
    }
  });

  it("shows the headline tiles", async () => {
    await openRollup(rollup);

    expect(tileValues(screen.getByRole("main"), ["Sessions", "Tool calls", "Failure rate", "Most failing program"])).toEqual({
      Sessions: "3",
      "Tool calls": "10",
      "Failure rate": "40%4 of 10 with a known outcome",
      "Most failing program": "npm2 of 6 calls failed",
    });
  });

  it("says that a session with unknown tool calls is left out, not counted as zero calls", async () => {
    await openRollup(rollup);

    expect(screen.getByText("1 Agent Host session not included: no readable Copilot CLI event log.")).toBeInTheDocument();
  });

  it("lists the sessions worst first, with a dash where the start or the rate is unknown", async () => {
    await openRollup(rollup);

    const table = screen.getByRole("table", { name: "Sessions" });
    expect(tableHeaders(table)).toEqual(["Session", "Started", "Tool calls", "Failed", "Failure rate"]);
    expect(tableRows(table)).toEqual([
      ["Fix the build", "2026-09-27 08:00", "6", "3", "50%"],
      ["Push release", "2026-09-26 08:00", "4", "1", "25%"],
      ["Agent Host session", "—", "2", "0", "—"],
    ]);
  });

  it("lists the top failing commands with the reason", async () => {
    await openRollup(rollup);

    const table = screen.getByRole("table", { name: "Top failing commands" });
    expect(tableHeaders(table)).toEqual(["Command", "Why", "Failures", "Sessions"]);
    expect(tableRows(table)).toEqual([
      ["npm run build", "Wrong directory", "2", "2"],
      ["git push", "Git state", "2", "1"],
    ]);
  });

  it("breaks the failures down by category, program and day", async () => {
    await openRollup(rollup);

    const categories = screen.getByRole("group", { name: "Failures by category" });
    expect(within(categories).getByRole("button", { name: "Wrong directory 2: 2 Failed" })).toBeInTheDocument();
    expect(within(categories).getByRole("button", { name: "Git state 2: 2 Failed" })).toBeInTheDocument();
    const programs = screen.getByRole("group", { name: "Shell calls by program" });
    expect(within(programs).getByRole("button", { name: "npm 6: 4 Succeeded, 2 Failed" })).toBeInTheDocument();
    expect(within(programs).getByRole("button", { name: "git 4: 2 Succeeded, 2 Failed" })).toBeInTheDocument();
    const days = screen.getByRole("group", { name: "Tool-call outcomes per day" });
    expect(within(days).getByRole("button", { name: "Day 09-26: 3 succeeded, 1 failed" })).toBeInTheDocument();
    expect(within(days).getByRole("button", { name: "Day 09-27: 3 succeeded, 2 failed, 1 interrupted" })).toBeInTheDocument();
  });

  it("opens a session's own audit from its row", async () => {
    const routes = standaloneBaselineRoutes({ "/api/sessions": [sessionSummary], "/api/audit": rollup });
    const { user } = renderBaselineApp({ routes: { ...routes, "/api/sessions/a": { ...sessionSummary, turns: [], systemPrompt: [], toolInventory: [] }, "/api/sessions/a/audit": makeSessionAudit({ sessionId: "a", title: "Fix the build" }) } });
    await user.click(await screen.findByLabelText("Analyze"));
    await screen.findByRole("button", { name: /Fix the build/ });
    await user.click(screen.getByLabelText("All sessions"));
    await user.click(within(await screen.findByRole("table", { name: "Sessions" })).getByRole("button", { name: "Fix the build" }));

    expect(await screen.findByRole("group", { name: "Failure rate" })).toBeInTheDocument();
    expect(screen.getByLabelText("Tool audit")).toBeChecked();
  });

  it("shows subagent figures, and says unread runs are unknown, not 0", async () => {
    await openRollup(makeSubagentRollup());

    expect(screen.getByRole("note")).toHaveTextContent("1 session has subagent runs the analyzer could not read. Their subagent calls are unknown, not 0.");
    expect(tileValues(screen.getByRole("main"), ["Sessions with unread runs"])).toEqual({ "Sessions with unread runs": "1 of 2their main-agent calls are counted" });
    const table = screen.getByRole("table", { name: "Sessions" });
    expect(tableHeaders(table)).toContain("Subagent calls");
    expect(tableRows(table).map((row) => row.slice(0, 4))).toEqual([
      ["Fix the build", "2026-09-27 08:00", "6", "21 run unread"],
      [HOSTILE_LABEL, "2026-09-26 08:00", "4", "1"],
      ["A pi session", "2026-09-25 08:00", "1", "n/a"],
    ]);
  });
});
