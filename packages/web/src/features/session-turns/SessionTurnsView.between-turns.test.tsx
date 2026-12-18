// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { makeTurn } from "../../test-support/turn-fixture.js";
import { SessionTurnsView, type SessionTurnsViewProps } from "./SessionTurnsView.js";

const credits = (index: number, value: number) => makeTurn({ index, usage: { ...makeTurn().usage, costAiCredits: { known: true, value } } });
const REASON = "Background runs kept working between turns.";

function view(session: Partial<Session>, layout: "wide" | "narrow" = "wide") {
  const turns = [credits(1, 1), credits(2, 2)];
  const base = { title: "Session", model: "m", usageDataAvailable: true, turns, costAiCredits: { known: true, value: 3 } } as unknown as Session;
  const props: SessionTurnsViewProps = {
    session: { ...base, ...session },
    layout,
    simulated: false,
    creditsKnown: true,
    turn: 0,
    selectedTurn: null,
    onSelectTurn: () => {},
    columns: ["turn", "aiCredits", "cumulative"],
    visibleColumns: ["turn", "aiCredits", "cumulative"],
    onColumnsChange: () => {},
    drawerShown: false,
    onOpenDetails: () => {},
    onToggleDetails: () => {},
    onCloseDetails: () => {},
    pane: null,
  };
  return render(<SessionTurnsView {...props} />);
}

describe("SessionTurnsView between turns", () => {
  it("explains the gap with the note and the footer, and leaves the turn count at the turns", () => {
    view({ betweenTurnsSpend: { aiCredits: 2, sessionTotalAiCredits: 5, reason: REASON } }, "narrow");
    expect(screen.getByRole("note")).toHaveTextContent(`2.00 AI Credits between turns. ${REASON}`);
    expect(screen.getByRole("rowheader", { name: "Between turns" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "AI Credits" })).toHaveTextContent("5.00");
    expect(screen.getByRole("group", { name: "Turns" })).toHaveTextContent("2");
  });

  it("shows neither note nor footer when the session has no spend between turns", () => {
    view({}, "narrow");
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(screen.queryByText(/between turns/i)).not.toBeInTheDocument();
  });
});
