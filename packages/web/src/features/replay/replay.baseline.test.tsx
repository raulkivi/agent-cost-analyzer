// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 3: the replay baseline run against the feature folder
// alone, with the session turns feature's slots as the shell composes them,
// over an in-memory transport and route (no App, no fetch). The expectations
// are the phase 0 baseline's own.
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  comparison,
  expectCompareModels,
  expectCoverageAndSelfCheck,
  expectOffRemovesFigures,
  expectPickerOffersVendorModels,
  expectSimulatedColumn,
  expectSummaryPanel,
  expectSummaryStrip,
  expectTurnSideBySide,
  full,
} from "../../test-support/replay-expectations.js";
import { makeReplay, REPLAY_PROFILES } from "../../test-support/replay-fixture.js";
import { ReplayInTurns } from "../../test-support/replay-shell.js";
import { renderFeature } from "../../test-support/feature-harness.js";

async function openSession(hash = "#/analyze/session/s1?provider=claude-code") {
  const feature = renderFeature((open) => <ReplayInTurns open={open} profiles={REPLAY_PROFILES} />, {
    hash,
    answers: { getSession: full, getSessionReplay: (params: unknown) => makeReplay({ model: (params as { model: string }).model }), compareSessionReplay: comparison },
  });
  await screen.findByRole("heading", { name: "Refactor the loader" });
  return feature;
}

async function replayOn(model: string) {
  const feature = await openSession();
  await feature.user.selectOptions(await screen.findByLabelText("Replay on"), model);
  await screen.findByRole("region", { name: "Replay summary" });
  return feature;
}

describe("feature baseline: session replay on another model, alone over an in-memory transport and route", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("A feature test must not reach fetch")));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("offers the vendors' models, marks the session's own, and says which cannot be simulated", async () => {
    await openSession();

    await expectPickerOffersVendorModels();
  });

  it("summarizes measured against simulated, in the words 'would have cost about'", async () => {
    await replayOn("claude-sonnet-5.5");

    expectSummaryStrip();
  });

  it("says how many turns were replayed, why one was not, and that the replay matches the log", async () => {
    await replayOn("claude-sonnet-5.5");

    expectCoverageAndSelfCheck();
  });

  it("adds a Simulated column to the turns table, with the unreplayed turn's reason and no invented figure", async () => {
    await replayOn("claude-sonnet-5.5");

    expectSimulatedColumn();
  });

  it("shows the selected turn's measured and simulated figures side by side, marked Partial", async () => {
    await replayOn("claude-sonnet-5.5");

    expectTurnSideBySide();
  });

  it("opens the summary panel with prices, coverage, self-check and the assumptions a replay cannot know", async () => {
    const { user } = await replayOn("claude-sonnet-5.5");

    await expectSummaryPanel(user);
  });

  it("removes the replay figures again on Off", async () => {
    const { user } = await replayOn("claude-sonnet-5.5");

    await expectOffRemovesFigures(user);
  });

  it("compares models by their simulated totals, an unpriced model as unknown", async () => {
    const { user } = await replayOn("claude-haiku-5.5");

    await expectCompareModels(user);
  });

  it("asks the API for the route's session, its replay and its comparison through the client, and for nothing else", async () => {
    const { user, transport } = await replayOn("claude-haiku-5.5");
    await user.click(screen.getByRole("button", { name: "Compare models" }));
    await screen.findByRole("table", { name: /Simulated cost of this session/ });

    expect(transport.calls.map((call) => call.method)).toEqual(["getSession", "getSessionReplay", "compareSessionReplay"]);
    expect(transport.calls[1]!.params).toEqual({ sessionId: "s1", model: "claude-haiku-5.5", provider: "claude-code" });
    expect(transport.calls[2]!.params).toMatchObject({ sessionId: "s1", provider: "claude-code", models: ["claude-haiku-5.5", "claude-opus-5.5", "claude-sonnet-5.5", "gpt-6.1-sol"] });
  });
});
