// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { ReplayTurnRow } from "../../view-models/index.js";
import { toTable, layoutLines } from "@agent-cost-analyzer/charts-core";
import { describeReplayChart, gapTitle, replayFormat, replayModel, replayTable } from "./chart-model.js";

const figure = (amount: number | null, label: "Measured" | "Simulated") => ({ text: amount === null ? "Unknown" : `${amount.toFixed(2)} AI Credits`, amount, known: amount !== null, label }) as const;

function turn(turnIndex: number, measured: number | null, simulated: number | null, replayed = true, reason = "no request trace for the turn"): ReplayTurnRow {
  return {
    turnIndex,
    replayed,
    ...(replayed ? { outcomeText: "cache hit" } : { notReplayedReason: reason }),
    measured: figure(measured, "Measured"),
    simulated: figure(simulated, "Simulated"),
  };
}

const values = (model: ReturnType<typeof replayModel>, key: string) => model.series.find((series) => series.key === key)!.data.map((datum) => (datum.kind === "unknown" ? null : datum.value));

describe("replayModel", () => {
  it("has a measured and a simulated series over the turns, keyed by turn index", () => {
    const model = replayModel([turn(7, 2, 1), turn(8, 4, 3)], "AI_CREDITS");
    expect(model.periods.map((period) => [period.key, period.label, period.longLabel])).toEqual([["7", "7", "Turn 7"], ["8", "8", "Turn 8"]]);
    expect(model.series.map((series) => series.key)).toEqual(["measured", "simulated"]);
    expect(values(model, "measured")).toEqual([2, 4]);
    expect(values(model, "simulated")).toEqual([1, 3]);
  });

  it("makes a turn not replayed unknown in the simulated series only, with the reason (Q3, Q5)", () => {
    const model = replayModel([turn(0, 2, 1), turn(1, 3, null, false), turn(2, 3, null, false), turn(3, 4, 2)], "AI_CREDITS");
    expect(values(model, "simulated")).toEqual([1, null, null, 2]);
    expect(values(model, "measured")).toEqual([2, 3, 3, 4]);
    expect(model.series[1]!.data[1]).toMatchObject({ kind: "unknown", reason: "not replayed: no request trace for the turn" });
  });

  it("breaks the line at an unknown figure and never draws it as 0", () => {
    const layout = layoutLines(replayModel([turn(0, 2, 1), turn(1, null, null), turn(2, 3, 2)], "AI_CREDITS"), { width: 100, height: 50 });
    expect(layout.series.map((series) => series.runs.map((run) => run.points.map((point) => point.value)))).toEqual([[[2], [3]], [[1], [2]]]);
    expect(layout.gaps.map((gap) => [gap.series, gap.from, gap.to])).toEqual([["measured", 1, 1], ["simulated", 1, 1]]);
  });

  it("has no drawn point when nothing is known", () => {
    const layout = layoutLines(replayModel([turn(0, null, null), turn(1, null, null)], "AI_CREDITS"), { width: 100, height: 50 });
    expect(layout.series.map((series) => series.runs)).toEqual([[], []]);
  });
});

describe("gapTitle", () => {
  it("words one turn, two, a run of three and mixed reasons for the simulated series", () => {
    const run = [turn(4, 1, null, false), turn(5, 1, null, false), turn(6, 1, null, false)];
    expect(gapTitle(run, "simulated", ["4"])).toBe("Turn 4: not replayed, no request trace for the turn");
    expect(gapTitle(run, "simulated", ["4", "5"])).toBe("Turns 4 and 5: not replayed, no request trace for the turn");
    expect(gapTitle(run, "simulated", ["4", "5", "6"])).toBe("Turns 4 to 6: not replayed, no request trace for the turn");
    expect(gapTitle([turn(0, 1, null, false, "a"), turn(1, 1, null, false, "b")], "simulated", ["0", "1"])).toBe("Turns 0 and 1: not replayed, for 2 reasons");
  });

  it("says a measured gap is a measured figure unknown, with its reason", () => {
    expect(gapTitle([turn(5, null, 2)], "measured", ["5"])).toBe("Turn 5: measured unknown, no figure for this turn");
  });
});

describe("replayTable", () => {
  it("is the core's table with the cache outcome of each replayed turn added as a last column", () => {
    const turns = [turn(0, 2, 1), turn(1, 3, null, false)];
    const model = replayModel(turns, "AI_CREDITS");
    const core = toTable(model, replayFormat(turns));
    const table = replayTable(core, turns);
    expect(table.columns).toEqual([...core.columns, "Cache"]);
    expect(table.rows.map((row) => row.cells.slice(0, -1))).toEqual(core.rows.map((row) => row.cells));
    expect(table.rows.map((row) => row.cells.at(-1)!.text)).toEqual(["cache hit", ""]);
    // The reason a turn was not replayed stays in the table, in the core's note column.
    expect(table.rows[1]!.cells.map((cell) => cell.text).join("|")).toContain("not replayed: no request trace for the turn");
  });

  it("writes the figures' own text and unknown for a turn with none", () => {
    const turns = [turn(0, 2, 1), turn(1, 3, null, false)];
    const table = replayTable(toTable(replayModel(turns, "AI_CREDITS"), replayFormat(turns)), turns);
    expect(table.rows.map((row) => row.cells.slice(0, 2).map((cell) => cell.text))).toEqual([["2.00 AI Credits", "1.00 AI Credits"], ["3.00 AI Credits", "unknown"]]);
  });
});

describe("describeReplayChart", () => {
  it("names the series, the size, what is not replayed and how many figures are unknown", () => {
    const text = describeReplayChart([turn(0, 2, 1), turn(1, 4, null, false), turn(2, 3, 2)], "AI_CREDITS", "claude-haiku-5.5");
    expect(text).toContain("AI Credits per turn, measured and simulated on claude-haiku-5.5");
    expect(text).toContain("3 turns");
    expect(text).toContain("1 turn not replayed");
    expect(text).toContain("highest measured 4.00 AI Credits at turn 1");
    expect(text).toContain("1 figure unknown");
  });

  it("says when no figure is known", () => {
    expect(describeReplayChart([turn(0, null, null)], "USD", "m")).toContain("no figure known");
  });
});
