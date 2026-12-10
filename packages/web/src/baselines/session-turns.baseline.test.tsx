// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the Analyze-mode session turns view.
// Must stay green through phases 2 and 3 (routes, feature split), so it
// asserts visible content only and reaches the view by user actions. The
// expectations are shared with the feature's own mount (phase 3).
import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes } from "./baseline-app.js";
import {
  SESSION_TITLE,
  expectExplanationFollowsSelection,
  expectFailedCallsLabel,
  expectNarrowKpiTiles,
  expectSessionHeader,
  expectTurnsTable,
  session,
  sessionSummary,
} from "../test-support/session-turns-expectations.js";

const routes = standaloneBaselineRoutes({ "/api/sessions": [sessionSummary], "/api/sessions/s-turns": session });

async function openSession(panelWidth?: number) {
  const app = renderBaselineApp({ routes, ...(panelWidth ? { panelWidth } : {}) });
  await app.user.click(await screen.findByLabelText("Analyze"));
  await app.user.click(await screen.findByRole("button", { name: /Refactor the price book loader/ }));
  await screen.findByRole("heading", { name: SESSION_TITLE });
  return app;
}

describe("baseline: session turns view", () => {
  afterEach(resetBaselineApp);

  it("shows the session header: title, model, usage availability and the AI Credits unknown note", async () => {
    await openSession();

    expectSessionHeader();
  });

  it("lists the session in the Sessions list with its title", async () => {
    await openSession();

    expect(screen.getByRole("heading", { name: "Sessions" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Refactor the price book loader/ })).toBeInTheDocument();
  });

  it("shows the turns table columns and one row per turn, with unknown figures as a dash", async () => {
    await openSession();

    expectTurnsTable();
  });

  it("flags a turn with failed tool calls in an accessible label", async () => {
    await openSession();

    expectFailedCallsLabel();
  });

  it("explains the selected turn and follows the selection to another row", async () => {
    const { user } = await openSession();

    await expectExplanationFollowsSelection(user);
  });

  it("shows the KPI tiles in a narrow panel, with the AI Credits total unknown and its coverage", async () => {
    await openSession(640);

    expectNarrowKpiTiles(screen.getByRole("main"));
  });
});
