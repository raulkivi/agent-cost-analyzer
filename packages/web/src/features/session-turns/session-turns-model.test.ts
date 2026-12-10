// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { makeTurn } from "../../test-support/turn-fixture.js";
import { allAiCreditsKnown, isSimulatedScenario, shownPane, showsExplanation, toolCallsAvailable } from "./session-turns-model.js";

const session = (turns = [makeTurn({ index: 0 })], extra: Partial<Session> = {}): Session => ({
  id: "s1",
  mode: "analyze",
  title: "Fix the loader",
  model: "example-model",
  usageDataAvailable: true,
  turns,
  turnCount: turns.length,
  costAiCredits: { known: false, reason: "not extracted" },
  ...extra,
});
const simulatedTurn = makeTurn({ index: 0, simulation: {} as never });
const unknownCredits = { known: false as const, reason: "not logged" };

describe("isSimulatedScenario", () => {
  it("is true for a Learn scenario with a simulated turn", () => {
    expect(isSimulatedScenario("learn", session([simulatedTurn]))).toBe(true);
  });

  it("is false in Analyze, without a session, and without a simulated turn", () => {
    expect(isSimulatedScenario("analyze", session([simulatedTurn]))).toBe(false);
    expect(isSimulatedScenario("learn", null)).toBe(false);
    expect(isSimulatedScenario("learn", session())).toBe(false);
  });
});

describe("allAiCreditsKnown", () => {
  it("is true when every turn's AI Credits are known", () => {
    expect(allAiCreditsKnown(session([makeTurn({ index: 0 }), makeTurn({ index: 1 })]))).toBe(true);
  });

  it("is false when one turn's are unknown, and for a session without turns", () => {
    const unknown = makeTurn({ index: 1, usage: { ...makeTurn().usage, costAiCredits: unknownCredits } });
    expect(allAiCreditsKnown(session([makeTurn({ index: 0 }), unknown]))).toBe(false);
    expect(allAiCreditsKnown(session([]))).toBe(false);
  });
});

describe("toolCallsAvailable", () => {
  const withCalls = makeTurn({ index: 0, toolCalls: [{ name: "read_file", argsSummary: "a.ts", outcome: { status: "success" } }] });

  it("is true when the turn has calls or the session has a tool inventory", () => {
    expect(toolCallsAvailable(session(), withCalls)).toBe(true);
    expect(toolCallsAvailable(session(undefined, { toolInventory: [{ name: "read_file", loaded: true, invokedInTurns: [] }] }), makeTurn())).toBe(true);
  });

  it("is false with neither, and without a session or turn", () => {
    expect(toolCallsAvailable(session(), makeTurn())).toBe(false);
    expect(toolCallsAvailable(null, null)).toBe(false);
  });
});

describe("shownPane", () => {
  it("is the route's pane", () => {
    expect(shownPane("analyze", "tools", false)).toBe("tools");
    expect(shownPane("learn", "vendors", true)).toBe("vendors");
  });

  it("shows the explanation for Vendors on a scenario that is not simulated", () => {
    expect(shownPane("learn", "vendors", false)).toBe("explanation");
  });
});

describe("showsExplanation", () => {
  it("in Analyze, on the Explanation tab only", () => {
    expect(showsExplanation("analyze", "explanation")).toBe(true);
    expect(showsExplanation("analyze", "system-prompt")).toBe(false);
    expect(showsExplanation("analyze", "tools")).toBe(false);
  });

  it("in Learn, on every tab but Vendors", () => {
    expect(showsExplanation("learn", "explanation")).toBe(true);
    expect(showsExplanation("learn", "vendors")).toBe(false);
  });
});
