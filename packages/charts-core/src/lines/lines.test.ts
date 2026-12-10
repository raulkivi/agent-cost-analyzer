// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { known, partial, unknown } from "../value/datum.js";
import { layoutLines, type LinesFrame } from "./layout.js";
import { lines, linesSummary, type LinesInput } from "./model.js";
import { linesTable } from "./table.js";

const PERIODS = ["a", "b", "c", "d", "e", "f"].map((key, index) => ({ key, label: `turn ${index}` }));
const LOST = unknown("no credits recorded");
const INPUT: LinesInput = {
  title: "AI Credits per turn",
  unit: "AI_CREDITS",
  periodLabel: "Turn",
  periods: PERIODS,
  // runs: a-b, c (a dot), e-f; d is unknown
  series: [{ key: "credits", label: "AI Credits", data: [known(1), known(3), known(2), LOST, known(0), partial(4)] }],
};
// A sparkline: no axes, 100 by 20 plot units.
const FRAME: LinesFrame = { width: 100, height: 20, yAxis: "none" };
const round = (value: number) => Math.round(value * 1e6) / 1e6;

describe("lines: the model", () => {
  it("keeps the periods and the series in order and counts unknown points", () => {
    const model = lines(INPUT);
    expect(model.kind).toBe("lines");
    expect(model.series.map((s) => s.key)).toEqual(["credits"]);
    expect(linesSummary(model)).toMatchObject({ count: 6, unknownCount: 1, partialCount: 1, peak: { key: "credits:f", value: 4 } });
  });

  it("rejects what cannot be drawn", () => {
    expect(() => lines({ ...INPUT, title: " " })).toThrow(RangeError);
    expect(() => lines({ ...INPUT, periodLabel: "" })).toThrow(RangeError);
    expect(() => lines({ ...INPUT, series: [] })).toThrow(RangeError);
    const many = Array.from({ length: 9 }, (_, index) => ({ key: `s${index}`, label: `S${index}`, data: INPUT.series[0]!.data }));
    expect(() => lines({ ...INPUT, series: many })).toThrow(RangeError);
    expect(() => lines({ ...INPUT, series: [INPUT.series[0]!, INPUT.series[0]!] })).toThrow(RangeError);
    expect(() => lines({ ...INPUT, periods: [PERIODS[0]!, PERIODS[0]!, ...PERIODS.slice(2)] })).toThrow(RangeError);
    expect(() => lines({ ...INPUT, series: [{ key: "credits", label: "AI Credits", data: [known(1)] }] })).toThrow(RangeError);
    expect(() => lines({ ...INPUT, series: [{ key: "credits", label: "AI Credits", data: [known(-1), ...INPUT.series[0]!.data.slice(1)] }] })).toThrow(RangeError);
    expect(() => lines({ ...INPUT, referenceLines: [{ key: "r", label: "Base", value: 1e20 }] })).toThrow(RangeError);
    expect(() => lines({ ...INPUT, referenceLines: [{ key: "r", label: "Base", value: Number.NaN }] })).toThrow(RangeError);
    const longer = Array.from({ length: 10_001 }, (_, index) => ({ key: `p${index}`, label: `${index}` }));
    expect(() => lines({ ...INPUT, periods: longer, series: [{ key: "x", label: "X", data: longer.map(() => known(1)) }] })).toThrow(RangeError);
  });

  it("accepts a chart with no period", () => {
    expect(lines({ ...INPUT, periods: [], series: [{ key: "x", label: "X", data: [] }] }).periods).toEqual([]);
  });
});

describe("lines: the layout", () => {
  const model = lines(INPUT);
  const layout = layoutLines(model, FRAME);
  const series = layout.series[0]!;

  it("puts the first period at the left edge and the last at the right, y growing downward from a zero baseline", () => {
    expect(layout.domain).toEqual([0, 4]);
    expect(series.points.map((p) => (p.kind === "unknown" ? null : [round(p.x), round(p.y)]))).toEqual([
      [0, 15],
      [20, 5],
      [40, 10],
      null,
      [80, 20],
      [100, 0],
    ]);
  });

  it("breaks the line at an unknown point: a run is a maximal sequence of points that are not unknown, and a run of one is a dot", () => {
    expect(series.runs.map((run) => [run.from, run.to, run.dot])).toEqual([
      [0, 2, false],
      [4, 5, false],
    ]);
    expect(series.runs[1]!.points.map((p) => p.kind)).toEqual(["known", "partial"]);
    const lone = layoutLines(lines({ ...INPUT, series: [{ key: "credits", label: "AI Credits", data: [LOST, known(2), LOST, LOST, LOST, LOST] }] }), FRAME);
    expect(lone.series[0]!.runs.map((run) => [run.from, run.to, run.dot])).toEqual([[1, 1, true]]);
  });

  it("draws an unknown point as no point at all, never 0, and a partial one at its known value", () => {
    const unknownPoint = series.points[3]!;
    expect(unknownPoint).toMatchObject({ kind: "unknown", reason: "no credits recorded" });
    expect("x" in unknownPoint || "y" in unknownPoint).toBe(false);
    expect(series.points[5]).toMatchObject({ kind: "partial", value: 4, y: 0 });
  });

  it("gives each run of adjacent unknown points one gap marker the width of its steps, labeled unknown", () => {
    expect(layout.gaps).toEqual([{ series: "credits", from: 3, to: 3, keys: ["d"], rect: { x: 50, y: 0, width: 20, height: 20 }, label: "unknown" }]);
    const edges = layoutLines(lines({ ...INPUT, series: [{ key: "credits", label: "AI Credits", data: [LOST, LOST, known(1), known(2), known(1), LOST] }] }), FRAME);
    expect(edges.gaps.map((gap) => [gap.from, gap.to, gap.rect.x, gap.rect.width])).toEqual([
      [0, 1, 0, 30],
      [5, 5, 90, 10],
    ]);
  });

  it("names the last known point of a series, for a direct label", () => {
    expect(series.last).toMatchObject({ key: "f", kind: "partial" });
    const none = layoutLines(lines({ ...INPUT, series: [{ key: "credits", label: "AI Credits", data: PERIODS.map(() => LOST) }] }), FRAME);
    expect(none.series[0]!.last).toBeNull();
    expect(none.series[0]!.runs).toEqual([]);
    expect(none.domain).toEqual([0, 1]);
    expect(none.gaps).toHaveLength(1);
  });

  it("puts a lone period in the middle, as a dot", () => {
    const one = layoutLines(lines({ ...INPUT, periods: [PERIODS[0]!], series: [{ key: "credits", label: "AI Credits", data: [known(2)] }] }), FRAME);
    expect(one.series[0]!.points[0]).toMatchObject({ x: 50, y: 0 });
    expect(one.series[0]!.runs[0]).toMatchObject({ dot: true });
  });

  it("draws a known 0 on the baseline and an all-zero chart on a 0 to 1 axis", () => {
    const zero = layoutLines(lines({ ...INPUT, series: [{ key: "credits", label: "AI Credits", data: PERIODS.map(() => known(0)) }] }), FRAME);
    expect(zero.domain).toEqual([0, 1]);
    expect(zero.series[0]!.points.every((p) => p.kind === "known" && p.y === 20)).toBe(true);
  });

  it("takes round ticks in nice mode, 0 and the top in data mode, and none in none mode", () => {
    expect(layout.ticks).toEqual([]);
    const nice = layoutLines(model, { ...FRAME, yAxis: "nice" });
    expect(nice.ticks.map((tick) => tick.value)).toEqual([0, 1, 2, 3, 4]);
    expect(nice.ticks[4]).toEqual({ value: 4, y: 0 });
    expect(layoutLines(model, { ...FRAME, yAxis: "data" }).ticks.map((tick) => tick.value)).toEqual([0, 4]);
  });

  it("keeps integer ticks for a count", () => {
    const counts = lines({ ...INPUT, unit: "count", series: [{ key: "n", label: "N", data: [known(1), known(2), known(1), known(2), known(1), known(2)] }] });
    expect(layoutLines(counts, { ...FRAME, yAxis: "nice", tickCount: 10 }).ticks.every((tick) => Number.isInteger(tick.value))).toBe(true);
  });

  it("lets a reference line and minTop widen the domain, and puts the line at its value", () => {
    const withLine = layoutLines(lines({ ...INPUT, referenceLines: [{ key: "base", label: "Base", value: 8 }] }), FRAME);
    expect(withLine.domain).toEqual([0, 8]);
    expect(withLine.referenceLines).toEqual([{ key: "base", label: "Base", value: 8, y: 0 }]);
    expect(layoutLines(model, { ...FRAME, minTop: 10 }).domain).toEqual([0, 10]);
  });

  it("draws several series on one axis, each with its own runs and gaps", () => {
    const two = lines({ ...INPUT, series: [...INPUT.series, { key: "other", label: "Other", data: [LOST, LOST, known(8), known(8), known(8), known(8)] }] });
    const both = layoutLines(two, FRAME);
    expect(both.domain).toEqual([0, 8]);
    expect(both.series.map((s) => s.runs.map((run) => [run.from, run.to]))).toEqual([[[0, 2], [4, 5]], [[2, 5]]]);
    expect(both.gaps.map((gap) => [gap.series, gap.from, gap.to])).toEqual([["credits", 3, 3], ["other", 0, 1]]);
  });

  it("rejects a frame with a bound outside its range, before any arithmetic", () => {
    for (const bad of [0, -1, Number.NaN, Infinity, 1e20]) expect(() => layoutLines(model, { ...FRAME, width: bad })).toThrow(RangeError);
    for (const bad of [0, -1, Number.NaN, 1e20]) expect(() => layoutLines(model, { ...FRAME, height: bad })).toThrow(RangeError);
    expect(() => layoutLines(model, { ...FRAME, tickCount: 21 })).toThrow(RangeError);
    expect(() => layoutLines(model, { ...FRAME, tickCount: 1.5 })).toThrow(RangeError);
    expect(() => layoutLines(model, { ...FRAME, minTop: -1 })).toThrow(RangeError);
    expect(() => layoutLines(model, { ...FRAME, minTop: 1e20 })).toThrow(RangeError);
  });
});

describe("lines: the table twin", () => {
  const format = (value: number) => value.toFixed(2);
  const table = linesTable(lines(INPUT), format);

  it("has a row per period and a column per series, unknown written as unknown, with the reason in a Note column", () => {
    expect(table.caption).toBe("AI Credits per turn");
    expect(table.rowHeader).toBe("Turn");
    expect(table.columns).toEqual(["AI Credits", "Note"]);
    expect(table.rows.map((row) => [row.key, row.cells.map((cell) => cell.text)])).toEqual([
      ["a", ["1.00", ""]],
      ["b", ["3.00", ""]],
      ["c", ["2.00", ""]],
      ["d", ["unknown", "no credits recorded"]],
      ["e", ["0.00", ""]],
      ["f", ["4.00", "partly known"]],
    ]);
    expect(table.rows.map((row) => row.cells[0]!.state)).toEqual(["known", "known", "known", "unknown", "known", "partial"]);
  });

  it("has no Note column when nothing needs one, and writes coverage when a point has it", () => {
    const plain = linesTable(lines({ ...INPUT, series: [{ key: "credits", label: "AI Credits", data: PERIODS.map(() => known(1)) }] }), format);
    expect(plain.columns).toEqual(["AI Credits"]);
    const covered = linesTable(lines({ ...INPUT, series: [{ key: "credits", label: "AI Credits", data: [known(1, { coverage: { known: 2, total: 2 } }), ...PERIODS.slice(1).map(() => known(1))] }] }), format);
    expect(covered.columns).toEqual(["AI Credits", "Coverage"]);
    expect(covered.rows[0]!.cells[1]!.text).toBe("all 2 turns known");
  });

  it("says each series' own words in multi-series charts and lists reference lines and notes last", () => {
    const two = lines({
      ...INPUT,
      series: [...INPUT.series, { key: "other", label: "Other", data: PERIODS.map(() => known(2)) }],
      referenceLines: [{ key: "base", label: "Base", value: 3 }],
      notes: [{ key: "why", header: "Why", text: "because" }],
    });
    const wide = linesTable(two, format);
    expect(wide.columns.slice(0, 2)).toEqual(["AI Credits", "Other"]);
    expect(wide.rows[3]!.cells.slice(0, 2).map((cell) => cell.text)).toEqual(["unknown", "2.00"]);
    expect(wide.annotations).toEqual([
      { key: "base", header: "Base", text: "3.00" },
      { key: "why", header: "Why", text: "because" },
    ]);
  });
});

