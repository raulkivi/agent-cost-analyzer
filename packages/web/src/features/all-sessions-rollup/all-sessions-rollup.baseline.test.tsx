// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 3: the all-sessions rollup baseline run against the feature
// folder alone, over an in-memory transport and route (no App, no fetch).
// The expectations are the phase 0 baseline's own.
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuditRollup } from "@agent-cost-analyzer/domain";
import { makeSubagentRollup } from "../../test-support/audit-fixture.js";
import {
  expectBreakdowns,
  expectHeadingAndRangeChoices,
  expectHeadlineTiles,
  expectSessionsWorstFirst,
  expectSubagentFigures,
  expectTopFailingCommands,
  expectUnknownSessionNote,
  rollup,
} from "../../test-support/all-sessions-rollup-expectations.js";
import { renderFeature } from "../../test-support/feature-harness.js";
import { AllSessionsRollup } from "./index.js";

async function mountRollup(answer: AuditRollup = rollup, onOpenSession: (sessionId: string) => void = () => undefined) {
  const feature = renderFeature(() => <AllSessionsRollup onOpenSession={onOpenSession} />, {
    hash: "#/analyze/rollup",
    answers: { getAuditRollup: answer },
  });
  await screen.findByRole("table", { name: "Sessions" });
  return feature;
}

describe("feature baseline: all-sessions rollup, alone over an in-memory transport and route", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("A feature test must not reach fetch")));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime("2026-10-27T12:00:00.000Z");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shows the heading and the date range choices, with 30 days chosen", async () => {
    await mountRollup();

    expectHeadingAndRangeChoices();
  });

  it("shows the headline tiles", async () => {
    const { container } = await mountRollup();

    expectHeadlineTiles(container);
  });

  it("says that a session with unknown tool calls is left out, not counted as zero calls", async () => {
    await mountRollup();

    expectUnknownSessionNote();
  });

  it("lists the sessions worst first, with a dash where the start or the rate is unknown", async () => {
    await mountRollup();

    expectSessionsWorstFirst();
  });

  it("lists the top failing commands with the reason", async () => {
    await mountRollup();

    expectTopFailingCommands();
  });

  it("breaks the failures down by category, program and day", async () => {
    await mountRollup();

    expectBreakdowns();
  });

  it("shows subagent figures, and says unread runs are unknown, not 0", async () => {
    const { container } = await mountRollup(makeSubagentRollup());

    expectSubagentFigures(container);
  });

  it("asks the API for the last 30 days of the rollup, and for nothing else", async () => {
    const { transport } = await mountRollup();

    expect(transport.calls).toEqual([{ method: "getAuditRollup", params: { since: "2026-09-27" } }]);
  });

  it("hands the session of a clicked row to the shell's callback", async () => {
    const onOpenSession = vi.fn();
    const { user } = await mountRollup(rollup, onOpenSession);

    await user.click(screen.getByRole("button", { name: "Push release" }));

    expect(onOpenSession).toHaveBeenCalledWith("b");
  });
});
