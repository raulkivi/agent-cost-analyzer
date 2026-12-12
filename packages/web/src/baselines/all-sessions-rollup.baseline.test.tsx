// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the all-sessions tool-audit rollup.
// Must stay green through phases 2 and 3 (routes, feature split), so it
// asserts visible content only and reaches the view by user actions.
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AuditRollup } from "@agent-cost-analyzer/domain";
import { makeSessionAudit, makeSubagentRollup } from "../test-support/audit-fixture.js";
import {
  expectBreakdowns,
  expectHeadingAndRangeChoices,
  expectHeadlineTiles,
  expectSessionsWorstFirst,
  expectSubagentFigures,
  expectTopFailingCommands,
  expectUnknownSessionNote,
  rollup,
  sessionSummary,
} from "../test-support/all-sessions-rollup-expectations.js";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes } from "./baseline-app.js";

// The rollup query carries a date range computed from "now"; the routes match
// the path without it, so the fixture does not depend on today's date.
async function openRollup(rollup: AuditRollup) {
  const app = renderBaselineApp({ routes: standaloneBaselineRoutes({ "/api/sessions": [sessionSummary], "/api/audit": rollup }) });
  await app.user.click(await screen.findByLabelText("Analyze"));
  await screen.findByRole("button", { name: /Fix the build/ });
  await app.user.click(screen.getByRole("tab", { name: "All sessions" }));
  await screen.findByRole("table", { name: "Sessions" });
  return app;
}

describe("baseline: all-sessions rollup view", () => {
  afterEach(resetBaselineApp);

  it("shows the heading and the date range choices, with 30 days chosen", async () => {
    await openRollup(rollup);

    expectHeadingAndRangeChoices();
  });

  it("shows the headline tiles", async () => {
    await openRollup(rollup);

    expectHeadlineTiles();
  });

  it("says that a session with unknown tool calls is left out, not counted as zero calls", async () => {
    await openRollup(rollup);

    expectUnknownSessionNote();
  });

  it("lists the sessions worst first, with a dash where the start or the rate is unknown", async () => {
    await openRollup(rollup);

    expectSessionsWorstFirst();
  });

  it("lists the top failing commands with the reason", async () => {
    await openRollup(rollup);

    expectTopFailingCommands();
  });

  it("breaks the failures down by category, program and day", async () => {
    await openRollup(rollup);

    expectBreakdowns();
  });

  it("opens a session's own audit from its row", async () => {
    const routes = standaloneBaselineRoutes({ "/api/sessions": [sessionSummary], "/api/audit": rollup });
    const { user } = renderBaselineApp({ routes: { ...routes, "/api/sessions/a": { ...sessionSummary, turns: [], systemPrompt: [], toolInventory: [] }, "/api/sessions/a/audit": makeSessionAudit({ sessionId: "a", title: "Fix the build" }) } });
    await user.click(await screen.findByLabelText("Analyze"));
    await screen.findByRole("button", { name: /Fix the build/ });
    await user.click(screen.getByRole("tab", { name: "All sessions" }));
    await user.click(within(await screen.findByRole("table", { name: "Sessions" })).getByRole("button", { name: "Fix the build" }));

    expect(await screen.findByRole("group", { name: "Failure rate" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Tool audit" })).toHaveAttribute("aria-selected", "true");
  });

  it("shows subagent figures, and says unread runs are unknown, not 0", async () => {
    await openRollup(makeSubagentRollup());

    expectSubagentFigures();
  });
});
