// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 3: the session tool audit baseline run against the feature
// folder alone, over an in-memory transport and route (no App, no fetch).
// The expectations are the phase 0 baseline's own.
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionAudit } from "@agent-cost-analyzer/domain";
import {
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
} from "../../test-support/session-tool-audit-expectations.js";
import { renderFeature } from "../../test-support/feature-harness.js";
import { SessionToolAudit } from "./index.js";

async function mountAudit({ hash = "#/analyze/session/s-audit/audit", answer = audit, onShowAllSessions = () => {} } = {}) {
  const feature = renderFeature((open) => <SessionToolAudit open={open} onShowAllSessions={onShowAllSessions} />, {
    hash,
    answers: { getSession: session, getSessionAudit: (params: unknown) => ({ ...answer, sessionId: (params as { sessionId: string }).sessionId }) },
  });
  await screen.findByRole("group", { name: "Failure rate" });
  return feature;
}

describe("feature baseline: session tool audit, alone over an in-memory transport and route", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("A feature test must not reach fetch")));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks for a session before it can show an audit", async () => {
    const { transport } = renderFeature((open) => <SessionToolAudit open={open} onShowAllSessions={() => {}} />, {
      hash: "#/analyze/audit",
      answers: {},
    });

    await screen.findByText("Select a session to audit its tool calls.");

    expectAskForSession();
    expect(transport.calls).toEqual([]);
  });

  it("shows the headline tiles with their notes", async () => {
    const { container } = await mountAudit();

    expectHeadlineTiles(container);
  });

  it("says that one outcome is unknown instead of counting it as a success or failure", async () => {
    await mountAudit();

    expectUnknownOutcomeNote();
  });

  it("lists the failed calls by default, with the outcome, exit code and evidence", async () => {
    await mountAudit();

    expectFailedCallsByDefault();
  });

  it("shows the unknown call, with a dash for its exit code, once the Unknown filter is on", async () => {
    const { user } = await mountAudit();

    await expectUnknownFilter(user);
  });

  it("counts each outcome on its filter chip", async () => {
    await mountAudit();

    expectFilterChipCounts();
  });

  it("breaks failures down by category and shell program", async () => {
    await mountAudit();

    expectBreakdowns();
  });

  it("shows the outcomes per turn, with the unknown call in turn 1", async () => {
    await mountAudit();

    expectPerTurnOutcomes();
  });

  it("lists the retried commands", async () => {
    await mountAudit();

    expectRetriedCommands();
  });

  it("asks the API for the route's session and its audit, and for nothing else", async () => {
    const { transport } = await mountAudit();

    expect(transport.calls).toEqual([
      { method: "getSession", params: { id: "s-audit" } },
      { method: "getSessionAudit", params: { sessionId: "s-audit" } },
    ]);
  });

  it("selects the turn of a clicked call in place, a replace on the route", async () => {
    const { user, source } = await mountAudit();

    await user.click(screen.getByRole("button", { name: "Turn 1: 1 failed, 1 interrupted, 1 unknown" }));

    expect(source.entries).toEqual(["#/analyze/session/s-audit/audit/turn/1"]);
  });

  it("opens the turn inspector for a call as a new history entry", async () => {
    const { user, source } = await mountAudit();

    await user.click(screen.getAllByRole("button", { name: /Inspect/ })[2]!);

    expect(source.entries).toEqual(["#/analyze/session/s-audit/audit", "#/analyze/session/s-audit/audit/turn/1/inspect"]);
  });

  it("offers the cross-session audit through the shell's callback when the session has no tool calls", async () => {
    const empty: SessionAudit = { ...audit, totals: { ...audit.totals, toolCalls: 0 }, calls: [] };
    const onShowAllSessions = vi.fn();
    const { user } = renderFeature((open) => <SessionToolAudit open={open} onShowAllSessions={onShowAllSessions} />, {
      hash: "#/analyze/session/s-audit/audit",
      answers: { getSession: session, getSessionAudit: empty },
    });

    await user.click(await screen.findByRole("button", { name: "View all sessions" }));

    expect(onShowAllSessions).toHaveBeenCalledTimes(1);
  });
});
