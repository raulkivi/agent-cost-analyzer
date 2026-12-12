// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the selected session's tool audit.
// Must stay green through phases 2 and 3 (routes, feature split), so it
// asserts visible content only and reaches the view by user actions. The
// expectations are shared with the feature's own mount (phase 3).
import { screen } from "@testing-library/react";
import { afterEach, describe, it } from "vitest";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes } from "./baseline-app.js";
import {
  SESSION_TITLE,
  audit,
  expectAskForSession,
  expectBreakdowns,
  expectFailedCallsByDefault,
  expectFilterChipCounts,
  expectHeadlineTiles,
  expectPerTurnOutcomes,
  expectRetriedCommands,
  expectUnknownFilter,
  expectUnknownOutcomeNote,
  session,
  sessionSummary,
} from "../test-support/session-tool-audit-expectations.js";

const routes = standaloneBaselineRoutes({
  "/api/sessions": [sessionSummary],
  "/api/sessions/s-audit": session,
  "/api/sessions/s-audit/audit": audit,
});

async function openAudit() {
  const app = renderBaselineApp({ routes });
  await app.user.click(await screen.findByLabelText("Analyze"));
  await app.user.click(await screen.findByRole("button", { name: new RegExp(SESSION_TITLE) }));
  await screen.findByText("first");
  await app.user.click(screen.getByRole("tab", { name: "Tool audit" }));
  await screen.findByRole("group", { name: "Failure rate" });
  return app;
}

describe("baseline: session tool audit view", () => {
  afterEach(resetBaselineApp);

  it("asks for a session before it can show an audit", async () => {
    const { user } = renderBaselineApp({ routes });
    await user.click(await screen.findByLabelText("Analyze"));
    await screen.findByRole("button", { name: new RegExp(SESSION_TITLE) });

    await user.click(screen.getByRole("tab", { name: "Tool audit" }));

    expectAskForSession();
  });

  it("shows the headline tiles with their notes", async () => {
    await openAudit();

    expectHeadlineTiles();
  });

  it("says that one outcome is unknown instead of counting it as a success or failure", async () => {
    await openAudit();

    expectUnknownOutcomeNote();
  });

  it("lists the failed calls by default, with the outcome, exit code and evidence", async () => {
    await openAudit();

    expectFailedCallsByDefault();
  });

  it("shows the unknown call, with a dash for its exit code, once the Unknown filter is on", async () => {
    const { user } = await openAudit();

    await expectUnknownFilter(user);
  });

  it("counts each outcome on its filter chip", async () => {
    await openAudit();

    expectFilterChipCounts();
  });

  it("breaks failures down by category and shell program", async () => {
    await openAudit();

    expectBreakdowns();
  });

  it("shows the outcomes per turn, with the unknown call in turn 1", async () => {
    await openAudit();

    expectPerTurnOutcomes();
  });

  it("lists the retried commands", async () => {
    await openAudit();

    expectRetriedCommands();
  });
});
