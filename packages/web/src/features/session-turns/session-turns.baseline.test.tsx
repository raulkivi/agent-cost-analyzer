// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 3: the session turns baseline run against the feature
// folder alone, over an in-memory transport and route (no App, no fetch).
// The expectations are the phase 0 baseline's own.
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SESSION_TITLE,
  expectExplanationFollowsSelection,
  expectFailedCallsLabel,
  expectNarrowKpiTiles,
  expectSessionHeader,
  expectTurnsTable,
  session,
} from "../../test-support/session-turns-expectations.js";
import type { Layout } from "../../lib/layout.js";
import type { RouteSession } from "../../state/use-route-session.js";
import { memoryViewStateStorage, type ViewStateStorage } from "../../state/view-state-storage.js";
import { renderFeature } from "../../test-support/feature-harness.js";
import { SessionPane, SessionTurns, useSessionTurnsView } from "./index.js";

// What the shell composes for this view: the turns, and the pane beside
// them at wide widths (in the details drawer otherwise).
function TurnsFeature({ open, layout, storage }: { open: RouteSession; layout: Layout; storage: ViewStateStorage }) {
  const view = useSessionTurnsView(storage);
  const pane = <SessionPane session={open.session} vendorsTab={false} />;
  return (
    <>
      <SessionTurns open={open} view={view} layout={layout} listColumn pane={pane} />
      {layout === "wide" && pane}
    </>
  );
}

async function mountTurns(layout: Layout = "wide") {
  const storage = memoryViewStateStorage();
  const feature = renderFeature((open) => <TurnsFeature open={open} layout={layout} storage={storage} />, {
    hash: "#/analyze/session/s-turns",
    answers: { getSession: session },
  });
  await screen.findByRole("heading", { name: SESSION_TITLE });
  return feature;
}

describe("feature baseline: session turns, alone over an in-memory transport and route", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("A feature test must not reach fetch")));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows the session header: title, model, usage availability and the AI Credits unknown note", async () => {
    await mountTurns();

    expectSessionHeader();
  });

  it("shows the turns table columns and one row per turn, with unknown figures as a dash", async () => {
    await mountTurns();

    expectTurnsTable();
  });

  it("flags a turn with failed tool calls in an accessible label", async () => {
    await mountTurns();

    expectFailedCallsLabel();
  });

  it("explains the selected turn and follows the selection to another row, written to the route in place", async () => {
    const { user, source } = await mountTurns();

    await expectExplanationFollowsSelection(user);

    expect(source.entries).toEqual(["#/analyze/session/s-turns/turn/2"]);
  });

  it("shows the KPI tiles in a narrow panel, with the AI Credits total unknown and its coverage", async () => {
    const { container } = await mountTurns("narrow");

    expectNarrowKpiTiles(container);
  });

  // Ledger v2 step 10: the timeline is the session's AI Credits per turn (its
  // one basis), the unknown turn hatched, and moving it selects the turn.
  it("draws the timeline from the session's AI Credits and selects turns from it", async () => {
    const { container, user, source } = await mountTurns();

    const slider = screen.getByRole("slider", { name: "Timeline" });
    expect(slider).toHaveAttribute("aria-valuetext", "Turn 1 of 4: 0.50 AI Credits");
    const columns = [...container.querySelectorAll<HTMLElement>(".scrubber-turn")];
    expect(columns.map((column) => column.title)).toEqual(["Turn 1: 0.50 AI Credits", "Turn 2: 1.25 AI Credits", "Turn 3: cost unknown", "Turn 4: 0.25 AI Credits"]);
    expect(columns[2]).toHaveClass("is-unknown");

    slider.focus();
    await user.keyboard("{End}");
    expect(source.entries).toEqual(["#/analyze/session/s-turns/turn/3"]);
    expect(screen.getByText("Turn 3 · why")).toBeInTheDocument();
  });

  it("asks the API for the route's session once, and for nothing else", async () => {
    const { transport, user } = await mountTurns();

    await expectExplanationFollowsSelection(user);

    expect(transport.calls).toEqual([{ method: "getSession", params: { id: "s-turns" } }]);
  });
});
