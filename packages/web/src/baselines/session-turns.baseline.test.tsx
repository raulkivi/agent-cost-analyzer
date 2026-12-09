// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the Analyze-mode session turns view.
// Must stay green through phases 2 and 3 (routes, feature split), so it
// asserts visible content only and reaches the view by user actions.
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { makeTurn } from "../test-support/turn-fixture.js";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes, tableHeaders, tableRows, tileValues } from "./baseline-app.js";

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

const sessionSummary: Session = {
  id: "s-turns",
  mode: "analyze",
  title: "Refactor the price book loader",
  model: "example-model",
  usageDataAvailable: true,
  turns: [],
  turnCount: 4,
  costAiCredits: { known: false, reason: "not extracted" },
};
const session: Session = {
  ...sessionSummary,
  turns,
  systemPrompt: [],
  toolInventory: [{ name: "read_file", loaded: true, invokedInTurns: [0] }],
};

const routes = standaloneBaselineRoutes({ "/api/sessions": [sessionSummary], "/api/sessions/s-turns": session });

async function openSession(panelWidth?: number) {
  const app = renderBaselineApp({ routes, ...(panelWidth ? { panelWidth } : {}) });
  await app.user.click(await screen.findByLabelText("Analyze"));
  await app.user.click(await screen.findByRole("button", { name: /Refactor the price book loader/ }));
  await screen.findByRole("heading", { name: "Refactor the price book loader" });
  return app;
}

describe("baseline: session turns view", () => {
  afterEach(resetBaselineApp);

  it("shows the session header: title, model, usage availability and the AI Credits unknown note", async () => {
    await openSession();

    expect(screen.getByRole("heading", { name: "Refactor the price book loader" })).toBeInTheDocument();
    expect(screen.getAllByText("example-model").length).toBeGreaterThan(0);
    expect(screen.getByText("usage: known")).toBeInTheDocument();
    // One turn's cost is unknown, so no sparkline and no total.
    expect(screen.getByText("AI Credits: unavailable")).toBeInTheDocument();
  });

  it("lists the session in the Sessions list with its title", async () => {
    await openSession();

    expect(screen.getByRole("heading", { name: "Sessions" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Refactor the price book loader/ })).toBeInTheDocument();
  });

  it("shows the turns table columns and one row per turn, with unknown figures as a dash", async () => {
    await openSession();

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
  });

  it("flags a turn with failed tool calls in an accessible label", async () => {
    await openSession();

    expect(screen.getByRole("img", { name: "1 of 2 tool calls failed" })).toBeInTheDocument();
  });

  it("explains the selected turn and follows the selection to another row", async () => {
    const { user } = await openSession();

    expect(screen.getByText("Turn 0 · why")).toBeInTheDocument();
    expect(screen.getByText("Reads the loader before changing it.")).toBeInTheDocument();
    expect(screen.getByText("read_file")).toBeInTheDocument();
    expect(screen.getByText("run_in_terminal")).toBeInTheDocument();
    expect(screen.getByText("npm test")).toBeInTheDocument();

    await user.click(within(screen.getByRole("table", { name: "" })).getAllByRole("row")[3]!);

    expect(screen.getByText("Turn 2 · why")).toBeInTheDocument();
    expect(screen.getByText("Runs the suite again; this turn's usage was not logged.")).toBeInTheDocument();
    expect(screen.getByText("No tools called this turn.")).toBeInTheDocument();
  });

  it("shows the KPI tiles in a narrow panel, with the AI Credits total unknown and its coverage", async () => {
    await openSession(640);

    expect(tileValues(screen.getByRole("main"), ["AI Credits", "Cache read", "Turns", "Tool calls"])).toEqual({
      "AI Credits": "unknown3 of 4 turns known",
      "Cache read": "69%3 of 4 turns known",
      Turns: "4",
      "Tool calls": "3 · 1 failed",
    });
  });
});
