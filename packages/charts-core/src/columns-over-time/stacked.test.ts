// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { known, partial, unknown } from "../value/datum.js";
import { layoutColumnsOverTime, type ColumnsFrame } from "./layout.js";
import { columnsOverTime, columnsOverTimeSummary, type ColumnsOverTimeInput } from "./model.js";
import { columnsOverTimeTable } from "./table.js";

const SERIES = [
  { key: "success", label: "Succeeded" },
  { key: "error", label: "Failed" },
];
const count = (success: number, error: number) => [
  { series: "success", datum: known(success) },
  { series: "error", datum: known(error) },
];
const INPUT: ColumnsOverTimeInput = {
  title: "Tool-call outcomes per turn",
  unit: "count",
  periodLabel: "Turn",
  valueLabel: "Tool calls",
  coverageNoun: "call",
  series: SERIES,
  columns: [
    { period: { key: "a", label: "0" }, parts: count(1, 9) },
    { period: { key: "b", label: "1" }, parts: count(0, 0) },
    { period: { key: "c", label: "2" }, parts: [{ series: "success", datum: known(4) }, { series: "error", datum: unknown("no outcome recorded") }] },
  ],
};
// 3 columns of 28 units, 20-unit bars, 100 high: the axis tops at 10.
const FRAME: ColumnsFrame = { width: 84, height: 100, minStep: 28, bar: { fraction: 1, inset: 8, max: 20 }, capHeight: 8 };

describe("stacked columns: the model", () => {
  it("totals each column's parts, so a column with an unknown part is partial", () => {
    const model = columnsOverTime(INPUT);
    expect(model.columns.map((column) => column.datum.kind)).toEqual(["known", "known", "partial"]);
    expect(model.columns[0]!.datum).toEqual(known(10));
    expect(columnsOverTimeSummary(model)).toMatchObject({ count: 3, partialCount: 1, peak: { key: "a", value: 10 } });
  });

  it("rejects mixed forms, parts without series, series without parts and a repeated series", () => {
    const plain = { period: { key: "z", label: "z" }, datum: known(1) };
    expect(() => columnsOverTime({ ...INPUT, columns: [...INPUT.columns, plain] })).toThrow(RangeError);
    expect(() => columnsOverTime({ ...INPUT, series: undefined })).toThrow(RangeError);
    expect(() => columnsOverTime({ ...INPUT, columns: [plain] })).toThrow(RangeError);
    expect(() => columnsOverTime({ ...INPUT, series: [SERIES[0]!, SERIES[0]!] })).toThrow(RangeError);
    expect(() => columnsOverTime({ ...INPUT, columns: [{ period: { key: "a", label: "0" }, parts: [{ series: "success", datum: known(1) }] }] })).toThrow(/error/);
  });

  it("accepts a stacked chart with no column at all", () => {
    expect(columnsOverTime({ ...INPUT, columns: [] }).columns).toEqual([]);
  });
});

describe("stacked columns: the layout", () => {
  const layout = layoutColumnsOverTime(columnsOverTime(INPUT), FRAME);

  it("stacks the segments from the baseline in series order, the bar spanning them all", () => {
    // Partial column present: the top 8 units are kept free, so 10 maps to y 8.
    expect(layout.domain).toEqual([0, 10]);
    const first = layout.slots[0]!;
    if (first.kind !== "known") throw new Error("expected known");
    expect(first.bar).toEqual({ x: 4, y: 8, width: 20, height: 92 });
    // Rounded to 6 places: the scale's arithmetic is binary.
    const round = (value: number) => Math.round(value * 1e6) / 1e6;
    expect(first.segments!.map(({ series, kind, value, rect }) => ({ series, kind, value, rect: { x: rect.x, y: round(rect.y), width: rect.width, height: round(rect.height) } }))).toEqual([
      { series: "success", kind: "known", value: 1, rect: { x: 4, y: 90.8, width: 20, height: 9.2 } },
      { series: "error", kind: "known", value: 9, rect: { x: 4, y: 8, width: 20, height: 82.8 } },
    ]);
  });

  it("draws a column of zeros as a known zero with no segment", () => {
    expect(layout.slots[1]).toMatchObject({ kind: "known", value: 0, segments: [], bar: { height: 0 } });
  });

  it("draws an unknown part as no segment and the column as partial, with a remainder above its known parts", () => {
    const slot = layout.slots[2]!;
    if (slot.kind !== "partial") throw new Error("expected partial");
    expect(slot.segments!.map((segment) => segment.series)).toEqual(["success"]);
    expect(slot.remainder.y + slot.remainder.height).toBeCloseTo(slot.bar.y, 9);
    expect(slot.remainder.height).toBe(8);
  });

  it("draws a column with no known part as a gap", () => {
    const model = columnsOverTime({ ...INPUT, columns: [{ period: { key: "u", label: "u" }, parts: [{ series: "success", datum: unknown("a") }, { series: "error", datum: unknown("b") }] }] });
    const only = layoutColumnsOverTime(model, FRAME);
    expect(only.slots[0]).toMatchObject({ kind: "unknown" });
    expect("segments" in only.slots[0]!).toBe(false);
    expect(only.gaps).toHaveLength(1);
  });

  it("leaves a plain column without segments", () => {
    const plain = columnsOverTime({ title: "t", unit: "count", periodLabel: "p", valueLabel: "v", columns: [{ period: { key: "a", label: "a" }, datum: known(1) }] });
    expect("segments" in layoutColumnsOverTime(plain, FRAME).slots[0]!).toBe(false);
  });

  it("keeps whole-number ticks only on a count axis", () => {
    const model = columnsOverTime({ ...INPUT, columns: [{ period: { key: "a", label: "0" }, parts: count(1, 0) }] });
    expect(layoutColumnsOverTime(model, FRAME).ticks.map((tick) => tick.value)).toEqual([0, 1]);
    const credits = columnsOverTime({ ...INPUT, unit: "AI_CREDITS", columns: [{ period: { key: "a", label: "0" }, parts: count(1, 0) }] });
    expect(layoutColumnsOverTime(credits, FRAME).ticks.map((tick) => tick.value)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
  });
});

describe("stacked columns: the table", () => {
  it("has a column per series and a cell per part, with the words of the value model", () => {
    const table = columnsOverTimeTable(columnsOverTime(INPUT), String);
    expect(table.columns).toEqual(["Succeeded", "Failed", "Note"]);
    expect(table.rows.map((row) => [row.header, row.state, ...row.cells.map((cell) => cell.text)])).toEqual([
      ["0", "known", "1", "9", ""],
      ["1", "known", "0", "0", ""],
      ["2", "partial", "4", "unknown", "partly known; Failed: no outcome recorded"],
    ]);
    expect(table.rows[2]!.cells.map((cell) => cell.state)).toEqual(["known", "unknown", "note"]);
  });

  it("adds a Total column on request, and the same footer as a plain chart", () => {
    const table = columnsOverTimeTable(columnsOverTime({ ...INPUT, totalColumn: true, totalsRow: true }), String);
    expect(table.columns.slice(0, 3)).toEqual(["Succeeded", "Failed", "Total"]);
    expect(table.rows[0]!.cells[2]).toEqual({ text: "10", state: "known" });
    expect(table.footer!.cells.map((cell) => cell.text).slice(0, 3)).toEqual(["5", "9", "14"]);
    expect(table.footer!.state).toBe("partial");
  });

  it("says a partial total's coverage when the parts carry counts", () => {
    const model = columnsOverTime({
      ...INPUT,
      columns: [{ period: { key: "a", label: "0" }, parts: [{ series: "success", datum: partial(4, { coverage: { known: 4, total: 6 } }) }, { series: "error", datum: known(1, { coverage: { known: 2, total: 2 } }) }] }],
    });
    const table = columnsOverTimeTable(model, String);
    expect(table.columns).toEqual(["Succeeded", "Failed", "Coverage"]);
    expect(table.rows[0]!.cells.map((cell) => cell.text)).toEqual(["4", "1", "6 of 8 calls known"]);
  });
});

describe("chart notes", () => {
  it("come last among the table's annotations, after the reference lines and markers", () => {
    const model = columnsOverTime({
      ...INPUT,
      referenceLines: [{ key: "r", value: 5, label: "Limit" }],
      markers: [{ key: "m", position: 1, label: "M", description: "A marker", kind: "event" }],
      notes: [{ key: "n", header: "Not on the axis", text: "12 calls have no time." }],
    });
    expect(columnsOverTimeTable(model, String).annotations.map((note) => note.key)).toEqual(["r", "m", "n"]);
  });

  it("must have their own key, and say something", () => {
    expect(() => columnsOverTime({ ...INPUT, referenceLines: [{ key: "n", value: 1, label: "L" }], notes: [{ key: "n", header: "H", text: "t" }] })).toThrow(RangeError);
    expect(() => columnsOverTime({ ...INPUT, notes: [{ key: "n", header: "H", text: " " }] })).toThrow(RangeError);
  });
});
