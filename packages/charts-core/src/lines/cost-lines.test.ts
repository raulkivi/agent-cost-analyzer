// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { checkLinesLayout } from "../testing/lines-layout-contract.js";
import { known, partial, unknown } from "../value/datum.js";
import { layoutLines } from "./layout.js";
import { lines, runningTotal, type LinesInput } from "./model.js";
import { linesTable } from "./table.js";

// What the cost-over-time lines need (task 4.3b, W16 to W19): points at band
// centers, price markers, a gap lane per series, coverage summed per period,
// and a running total that never guesses.
const PERIODS = ["w1", "w2", "w3", "w4"].map((key) => ({ key, label: key, longLabel: `Week ${key}` }));
const LOST = unknown("no known cost for these turns", { coverage: { known: 0, total: 2 } });
const cov = (knownTurns: number, total: number) => ({ coverage: { known: knownTurns, total } });
const INPUT: LinesInput = {
  title: "Cost",
  unit: "AI_CREDITS",
  periodLabel: "Week",
  periods: PERIODS,
  series: [
    { key: "a", label: "Portal", data: [known(2, cov(1, 1)), LOST, LOST, known(4, cov(2, 2))] },
    { key: "b", label: "Billing", data: [known(1, cov(1, 1)), known(3, cov(3, 3)), LOST, partial(1, cov(1, 2))] },
  ],
};

describe("runningTotal (W16)", () => {
  it("adds every known figure; an unknown period stays unknown and every later total is a lower bound", () => {
    const totals = runningTotal([known(2, cov(1, 1)), LOST, known(4, cov(2, 2)), known(0, cov(0, 0))]);
    expect(totals.map((datum) => [datum.kind, datum.kind === "unknown" ? null : datum.value])).toEqual([
      ["known", 2],
      ["unknown", null],
      ["partial", 6],
      ["partial", 6],
    ]);
    expect(totals[2]!.coverage).toEqual({ known: 3, total: 5 });
  });

  it("stays known when nothing is missing and turns partial after a partly known period", () => {
    expect(runningTotal([known(1), known(2)]).map((datum) => datum.kind)).toEqual(["known", "known"]);
    expect(runningTotal([partial(1, cov(1, 2)), known(2, cov(1, 1))]).map((datum) => datum.kind)).toEqual(["partial", "partial"]);
    expect(runningTotal([])).toEqual([]);
  });
});

describe("lines for the cost charts", () => {
  const model = lines({ ...INPUT, markers: [{ key: "m", position: 1.5, label: "Price change", description: "cheaper", kind: "documented" }] });

  it("puts points at band centers when asked, and markers at their position", () => {
    const layout = layoutLines(model, { width: 400, height: 100, x: "band" });
    expect(layout.series[0]!.points.map((point) => (point.kind === "unknown" ? null : point.x))).toEqual([50, null, null, 350]);
    expect(layout.xs).toEqual([50, 150, 250, 350]);
    expect(layout.markers).toEqual([{ key: "m", kind: "documented", label: "Price change", x: 150 }]);
    expect(checkLinesLayout(model, layout)).toEqual([]);
  });

  it("keeps edge-to-edge points by default", () => {
    const layout = layoutLines(model, { width: 300, height: 100 });
    expect(layout.series[0]!.points.map((point) => (point.kind === "unknown" ? null : point.x))).toEqual([0, null, null, 300]);
    // Position 1.5 is the second period's center, which edge mode puts at 100.
    expect(layout.markers[0]!.x).toBe(100);
  });

  it("gives each series' gaps a lane of their own when asked, labeled once per run", () => {
    const layout = layoutLines(model, { width: 400, height: 100, x: "band", gapLanes: true });
    expect(layout.gaps.map((gap) => [gap.series, gap.from, gap.to, gap.rect])).toEqual([
      ["a", 1, 2, { x: 100, y: 0, width: 200, height: 50 }],
      ["b", 2, 2, { x: 200, y: 50, width: 100, height: 50 }],
    ]);
    expect(checkLinesLayout(model, layout)).toEqual([]);
  });

  it("checks rule L9 on the markers", () => {
    const layout = layoutLines(model, { width: 400, height: 100, x: "band" });
    expect(checkLinesLayout(model, { ...layout, markers: [] })).toEqual(["L9: marker m is not in the layout"]);
  });

  it("writes one coverage per period, summed over the series, when asked", () => {
    const table = linesTable(lines({ ...INPUT, coverageBy: "period" }), String);
    expect(table.columns).toEqual(["Portal", "Billing", "Coverage", "Note"]);
    expect(table.rows.map((row) => row.cells.map((cell) => cell.text))).toEqual([
      ["2", "1", "all 2 turns known", ""],
      ["unknown", "3", "3 of 5 turns known", "Portal: no known cost for these turns"],
      ["unknown", "unknown", "0 of 4 turns known", "Portal: no known cost for these turns; Billing: no known cost for these turns"],
      ["4", "1", "3 of 4 turns known", ""],
    ]);
    expect(table.annotations).toEqual([]);
  });

  it("puts the markers in the table's annotations after the reference lines", () => {
    const table = linesTable(lines({ ...INPUT, referenceLines: [{ key: "base", value: 100, label: "Base period" }], markers: [{ key: "m", position: 1, label: "Price change", description: "cheaper", kind: "documented" }] }), String);
    expect(table.annotations).toEqual([
      { key: "base", header: "Base period", text: "100" },
      { key: "m", header: "Price change", text: "cheaper" },
    ]);
  });

  it("rejects a marker off the axis and a repeated key", () => {
    expect(() => lines({ ...INPUT, markers: [{ key: "m", position: 5, label: "x", description: "x", kind: "documented" }] })).toThrow(RangeError);
    expect(() => lines({ ...INPUT, markers: [{ key: "m", position: -0.1, label: "x", description: "x", kind: "documented" }] })).toThrow(RangeError);
    expect(() => lines({ ...INPUT, referenceLines: [{ key: "m", value: 1, label: "x" }], markers: [{ key: "m", position: 1, label: "x", description: "x", kind: "documented" }] })).toThrow(RangeError);
  });

  it("thins the axis labels as the columns do, at the points' x", () => {
    const layout = layoutLines(model, { width: 400, height: 100, x: "band", labels: { maxLabels: 2 } });
    expect(layout.axisLabels).toEqual([
      { index: 0, key: "w1", label: "w1", x: 50 },
      { index: 2, key: "w3", label: "w3", x: 250 },
    ]);
    expect(layoutLines(model, { width: 400, height: 100 }).axisLabels.map((label) => label.index)).toEqual([0, 1, 2, 3]);
  });
});
