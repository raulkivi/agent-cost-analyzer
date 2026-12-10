// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The session turns baseline's fixture and expectations, shared by its two
// mounts: the whole App (baselines/session-turns.baseline.test.tsx, phase 0)
// and the feature folder alone over an in-memory transport and route
// (features/session-turns/session-turns.baseline.test.tsx, phase 3). Both
// must show the same headings, figures and table rows. No mounting here.
import { screen, within } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { expect } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { makeTurn } from "./turn-fixture.js";
import { tableHeaders, tableRows, tileValues } from "../baselines/baseline-app.js";

const unknownCredits = { known: false as const, reason: "The log records no cost for this turn." };
const unknownTokens = { known: false as const, reason: "not recorded" };

// Four turns: turn 2 has no usage figures at all, so the totals must say
// "unknown" instead of summing the other three.
const turns = [
  makeTurn({
    index: 0,
    explanation: "Reads the loader before changing it.",
    toolCalls: [
      { name: "read_file", argsSummary: "src/loader.ts", outcome: { status: "success" } },
      { name: "run_in_terminal", argsSummary: "npm test", shell: { command: "npm test", program: "npm" }, outcome: { status: "error", exitCode: 1 } },
    ],
    usage: { ...makeTurn().usage, costAiCredits: { known: true, value: 0.5 } },
  }),
  makeTurn({
    index: 1,
    explanation: "Edits the loader to cache parsed prices.",
    toolCalls: [{ name: "replace_string_in_file", argsSummary: "src/loader.ts", outcome: { status: "success" } }],
    usage: { ...makeTurn().usage, uncachedInput: { known: true, value: 1_000 }, cacheRead: { known: true, value: 3_000 }, cacheWrite: { known: true, value: 0 }, roundsCount: 2, costAiCredits: { known: true, value: 1.25 } },
  }),
  makeTurn({
    index: 2,
    explanation: "Runs the suite again; this turn's usage was not logged.",
    usage: { ...makeTurn().usage, uncachedInput: unknownTokens, cacheRead: unknownTokens, cacheWrite: unknownTokens, output: unknownTokens, costAiCredits: unknownCredits },
  }),
  makeTurn({ index: 3, explanation: "Summarizes the change.", usage: { ...makeTurn().usage, costAiCredits: { known: true, value: 0.25 } } }),
];

export const SESSION_TITLE = "Refactor the price book loader";

export const sessionSummary: Session = {
  id: "s-turns",
  mode: "analyze",
  title: SESSION_TITLE,
  model: "example-model",
  usageDataAvailable: true,
  turns: [],
  turnCount: 4,
  costAiCredits: { known: false, reason: "not extracted" },
};
export const session: Session = {
  ...sessionSummary,
  turns,
  systemPrompt: [],
  toolInventory: [{ name: "read_file", loaded: true, invokedInTurns: [0] }],
};

export function expectSessionHeader(): void {
  expect(screen.getByRole("heading", { name: SESSION_TITLE })).toBeInTheDocument();
  expect(screen.getAllByText("example-model").length).toBeGreaterThan(0);
  expect(screen.getByText("usage: known")).toBeInTheDocument();
  // One turn's cost is unknown: the sparkline still draws the known turns and says so.
  expect(screen.getByRole("img", { name: "AI Credits sparkline, 1 turn unknown" })).toBeInTheDocument();
  expect(screen.queryByText("AI Credits: unavailable")).not.toBeInTheDocument();
}

export function expectTurnsTable(): void {
  const table = screen.getByRole("table", { name: "" });
  expect(tableHeaders(table)).toEqual([
    "Turn", "Trigger", "Rounds", "Calls", "Uncached in", "Cache read", "Cache write", "Tool", "Vision", "Reasoning", "Output", "AI Credits", "Cumulative", "Model",
  ]);
  expect(tableRows(table)).toEqual([
    ["0", "—", "3", "2✕1", "100", "300", "200", "0", "0", "10", "20", "0.50", "0.50", "example-model"],
    ["1", "—", "2", "1", "1,000", "3,000", "0", "0", "0", "10", "20", "1.25", "1.75", "example-model"],
    ["2", "—", "3", "0", "—", "—", "—", "0", "0", "10", "—", "—", "—", "example-model"],
    ["3", "—", "3", "0", "100", "300", "200", "0", "0", "10", "20", "0.25", "—", "example-model"],
  ]);
}

export function expectFailedCallsLabel(): void {
  expect(screen.getByRole("img", { name: "1 of 2 tool calls failed" })).toBeInTheDocument();
}

// Turn 0's explanation, then turn 2's after a click on its row.
export async function expectExplanationFollowsSelection(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  expect(screen.getByText("Turn 0 · why")).toBeInTheDocument();
  expect(screen.getByText("Reads the loader before changing it.")).toBeInTheDocument();
  expect(screen.getByText("read_file")).toBeInTheDocument();
  expect(screen.getByText("run_in_terminal")).toBeInTheDocument();
  expect(screen.getByText("npm test")).toBeInTheDocument();

  await user.click(within(screen.getByRole("table", { name: "" })).getAllByRole("row")[3]!);

  expect(screen.getByText("Turn 2 · why")).toBeInTheDocument();
  expect(screen.getByText("Runs the suite again; this turn's usage was not logged.")).toBeInTheDocument();
  expect(screen.getByText("No tools called this turn.")).toBeInTheDocument();
}

// The KPI tiles of a narrow panel, with the AI Credits total unknown and its coverage.
export function expectNarrowKpiTiles(container: HTMLElement): void {
  expect(tileValues(container, ["AI Credits", "Cache read", "Turns", "Tool calls"])).toEqual({
    "AI Credits": "unknown3 of 4 turns known",
    "Cache read": "69%3 of 4 turns known",
    Turns: "4",
    "Tool calls": "3 · 1 failed",
  });
}
