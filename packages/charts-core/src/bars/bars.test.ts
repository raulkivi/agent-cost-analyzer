// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { known, partial, unknown, type Datum } from "../value/datum.js";
import { layoutBars, type BarsFrame } from "./layout.js";
import { bars, barsSummary, type BarsInput } from "./model.js";
import { barsTable } from "./table.js";

const SERIES = [
  { key: "ok", label: "Succeeded" },
  { key: "bad", label: "Failed" },
];
const row = (key: string, ok: Datum, bad: Datum = known(0)) => ({ key, label: key.toUpperCase(), parts: [{ series: "ok", datum: ok }, { series: "bad", datum: bad }] });
const INPUT: BarsInput = {
  title: "Shell calls by program",
  unit: "count",
  categoryLabel: "Program",
  coverageNoun: "call",
  series: SERIES,
  rows: [row("npm", known(6), known(2)), row("git", known(2)), row("idle", known(0)), row("lost", unknown("no outcome recorded"), unknown("no outcome recorded")), row("some", known(1), partial(1, { coverage: { known: 1, total: 3 } }))],
};
// 100 units wide (percent), 20-high rows with 12-high bars, 4 units kept for a remainder, 8-wide gaps.
const FRAME: BarsFrame = { width: 100, rowHeight: 20, barHeight: 12, axis: "data", capWidth: 4, gapWidth: 8 };
const round = (value: number) => Math.round(value * 1e6) / 1e6;

describe("bars: the model", () => {
  it("totals each row's parts and keeps their order", () => {
    const model = bars(INPUT);
    expect(model.rows.map((r) => [r.key, r.datum.kind])).toEqual([["npm", "known"], ["git", "known"], ["idle", "known"], ["lost", "unknown"], ["some", "partial"]]);
    expect(model.rows[0]!.datum).toEqual(known(8));
    expect(barsSummary(model)).toMatchObject({ count: 5, unknownCount: 1, partialCount: 1, peak: { key: "npm", value: 8 } });
  });

  it("rejects an empty title, no series, a repeated row key, a bad reference value and too many rows", () => {
    expect(() => bars({ ...INPUT, title: " " })).toThrow(RangeError);
    expect(() => bars({ ...INPUT, categoryLabel: "" })).toThrow(RangeError);
    expect(() => bars({ ...INPUT, series: [], rows: [] })).toThrow(RangeError);
    expect(() => bars({ ...INPUT, rows: [INPUT.rows[0]!, INPUT.rows[0]!] })).toThrow(RangeError);
    expect(() => bars({ ...INPUT, referenceLines: [{ key: "r", label: "Measured", value: Number.NaN }] })).toThrow(RangeError);
    expect(() => bars({ ...INPUT, referenceLines: [{ key: "r", label: "Measured", value: -1 }] })).toThrow(RangeError);
    expect(() => bars({ ...INPUT, referenceLines: [{ key: "r", label: "Measured", value: 1e20 }] })).toThrow(RangeError);
    const many = Array.from({ length: 10_001 }, (_, index) => row(`k${index}`, known(1)));
    expect(() => bars({ ...INPUT, rows: many })).toThrow(RangeError);
  });

  it("accepts a chart with no row", () => {
    expect(bars({ ...INPUT, rows: [] }).rows).toEqual([]);
  });
});

describe("bars: the layout", () => {
  const layout = layoutBars(bars(INPUT), FRAME);

  it("draws a known row as segments from the left edge in series order, the longest at the full width less the room kept for a remainder", () => {
    // A partly known row is present, so 4 of the 100 units are kept free: 8 maps to 96.
    expect(layout.domain).toEqual([0, 8]);
    const slot = layout.slots[0]!;
    if (slot.kind !== "known") throw new Error("expected known");
    expect(slot.band).toEqual({ x: 0, y: 0, width: 100, height: 20 });
    expect(slot.bar).toEqual({ x: 0, y: 4, width: 96, height: 12 });
    expect(slot.segments!.map(({ series, rect }) => [series, rect.x, rect.width])).toEqual([
      ["ok", 0, 72],
      ["bad", 72, 24],
    ]);
  });

  it("draws a row of zeros as a known zero with no segment", () => {
    expect(layout.slots[2]).toMatchObject({ kind: "known", value: 0, segments: [], bar: { width: 0 } });
  });

  it("draws an unknown row as a fixed-width gap at the start, never a bar and never 0", () => {
    const slot = layout.slots[3]!;
    expect(slot).toMatchObject({ kind: "unknown", reason: "no outcome recorded", gap: { x: 0, y: 64, width: 8, height: 12 } });
    expect("bar" in slot).toBe(false);
    expect(layout.gaps).toEqual([{ from: 3, to: 3, keys: ["lost"], rect: { x: 0, y: 64, width: 8, height: 12 }, label: "unknown" }]);
  });

  it("draws a row with an unknown or partly known part as its known part plus a fixed-width remainder at the end", () => {
    const slot = layout.slots[4]!;
    if (slot.kind !== "partial") throw new Error("expected partial");
    expect(slot.value).toBe(2);
    expect(round(slot.bar.width)).toBe(24);
    expect(slot.remainder).toEqual({ x: slot.bar.x + slot.bar.width, y: 84, width: 4, height: 12 });
    expect(slot.segments!.map((segment) => [segment.series, segment.kind])).toEqual([["ok", "known"], ["bad", "partial"]]);
  });

  it("keeps rows in the caller's order, one row high each, and reports the plot's size", () => {
    expect(layout.slots.map((slot) => slot.key)).toEqual(["npm", "git", "idle", "lost", "some"]);
    expect(layout.slots.map((slot) => slot.band.y)).toEqual([0, 20, 40, 60, 80]);
    expect(layout.width).toBe(100);
    expect(layout.height).toBe(100);
  });

  it("reserves no room when no row is partly known", () => {
    const plain = bars({ ...INPUT, rows: [INPUT.rows[0]!, INPUT.rows[1]!] });
    expect(layoutBars(plain, FRAME).slots[0]).toMatchObject({ bar: { width: 100 } });
  });

  it("does not let unknown rows set the scale: all unknown is a 0 to 1 axis", () => {
    const lost = bars({ ...INPUT, rows: [INPUT.rows[3]!] });
    expect(layoutBars(lost, FRAME).domain).toEqual([0, 1]);
  });

  it("spans at least minTop, as the horizontal bars do today (a fraction of 1 is not a full bar)", () => {
    const small = bars({ ...INPUT, unit: "USD", rows: [row("a", known(0.25))] });
    expect(layoutBars(small, { ...FRAME, minTop: 1 }).slots[0]).toMatchObject({ bar: { width: 25 } });
    expect(layoutBars(small, FRAME).slots[0]).toMatchObject({ bar: { width: 100 } });
  });

  it("takes a fixed domain top for a share", () => {
    const share = bars({ ...INPUT, unit: "percent", rows: [row("a", known(25))] });
    expect(layoutBars(share, { ...FRAME, domainTop: 100 }).slots[0]).toMatchObject({ bar: { width: 25 } });
  });

  it("never draws a value above 0 narrower than minBarWidth", () => {
    const thin = bars({ ...INPUT, rows: [row("a", known(1000)), row("b", known(1))] });
    expect(layoutBars(thin, { ...FRAME, minBarWidth: 2 }).slots[1]).toMatchObject({ bar: { width: 2 } });
  });

  it("gives a nice axis its ticks and a reference line its place, which the axis spans", () => {
    const model = bars({ ...INPUT, unit: "USD", rows: [row("a", known(4.82))], referenceLines: [{ key: "m", label: "Measured", value: 11.69 }] });
    const nice = layoutBars(model, { ...FRAME, axis: "nice" });
    expect(nice.domain).toEqual([0, 12]);
    expect(nice.ticks.map((tick) => tick.value)).toEqual([0, 2, 4, 6, 8, 10, 12]);
    expect(nice.referenceLines).toEqual([{ key: "m", label: "Measured", value: 11.69, x: (11.69 / 12) * 100 }]);
    expect(layoutBars(model, { ...FRAME, axis: "none" }).ticks).toEqual([]);
    expect(layoutBars(model, FRAME).ticks.map((tick) => tick.value)).toEqual([0, 11.69]);
  });

  it("rejects a frame outside its bounds before any arithmetic", () => {
    const model = bars(INPUT);
    for (const frame of [{ ...FRAME, width: 0 }, { ...FRAME, width: 1e20 }, { ...FRAME, rowHeight: -1 }, { ...FRAME, barHeight: 30 }, { ...FRAME, capWidth: 60 }, { ...FRAME, gapWidth: 200 }, { ...FRAME, tickCount: 1.5 }, { ...FRAME, minTop: Number.NaN }, { ...FRAME, domainTop: 0 }]) {
      expect(() => layoutBars(model, frame)).toThrow(RangeError);
    }
  });
});

describe("bars: parts that count the same items", () => {
  // Token types of the same turns: 2 of 3 turns report the cache read, none the reasoning.
  const overlapping: BarsInput = {
    title: "Tokens by model",
    unit: "tokens",
    categoryLabel: "Model",
    series: [
      { key: "in", label: "Input" },
      { key: "cache", label: "Cache read" },
      { key: "think", label: "Reasoning" },
    ],
    partsOverlap: true,
    rows: [
      {
        key: "claude",
        label: "claude",
        parts: [
          { series: "in", datum: known(300, { coverage: { known: 3, total: 3 } }) },
          { series: "cache", datum: partial(1600, { coverage: { known: 2, total: 3 } }) },
          { series: "think", datum: unknown("No reasoning tokens recorded", { coverage: { known: 0, total: 3 } }) },
        ],
      },
    ],
  };

  it("gives the row no coverage of its own, since 8 of 9 'turns' would count each turn once per part", () => {
    const row = bars(overlapping).rows[0]!;
    expect(row.datum).toEqual(partial(1900));
    expect(bars({ ...overlapping, partsOverlap: false }).rows[0]!.datum).toMatchObject({ kind: "partial", coverage: { known: 5, total: 9 } });
  });

  it("says each part's own coverage in its table cell", () => {
    const table = barsTable(bars(overlapping), String);
    expect(table.columns).toEqual(["Input", "Cache read", "Reasoning", "Total", "Note"]);
    expect(table.rows[0]!.cells.map((cell) => cell.text)).toEqual(["300", "1600 (2 of 3 turns known)", "unknown", "1900", "partly known; Reasoning: No reasoning tokens recorded"]);
    expect(table.rows[0]!.cells.map((cell) => cell.state)).toEqual(["known", "partial", "unknown", "partial", "note"]);
  });
});

describe("bars: the table", () => {
  it("has a column per series, a Total, and a cell per part in the words of the value model", () => {
    const table = barsTable(bars(INPUT), String);
    expect(table.caption).toBe("Shell calls by program");
    expect(table.rowHeader).toBe("Program");
    expect(table.columns).toEqual(["Succeeded", "Failed", "Total", "Note"]);
    expect(table.rows.map((r) => [r.header, r.state, ...r.cells.map((cell) => cell.text)])).toEqual([
      ["NPM", "known", "6", "2", "8", ""],
      ["GIT", "known", "2", "0", "2", ""],
      ["IDLE", "known", "0", "0", "0", ""],
      ["LOST", "unknown", "unknown", "unknown", "unknown", "no outcome recorded"],
      ["SOME", "partial", "1", "1", "2", "partly known"],
    ]);
  });

  it("leaves out the Total column on request, and has no optional column when nothing needs it", () => {
    const table = barsTable(bars({ ...INPUT, rows: [INPUT.rows[0]!], totalColumn: false }), String);
    expect(table.columns).toEqual(["Succeeded", "Failed"]);
  });

  it("says a row's coverage when the parts carry counts, and lists the reference lines and notes last", () => {
    const model = bars({
      ...INPUT,
      unit: "USD",
      rows: [row("a", partial(4, { coverage: { known: 4, total: 6 } }), known(1, { coverage: { known: 2, total: 2 } }))],
      referenceLines: [{ key: "m", label: "Measured", value: 3 }],
      notes: [{ key: "n", header: "Left out", text: "Two rows are hidden." }],
    });
    const table = barsTable(model, (value) => `$${value}`);
    expect(table.columns).toEqual(["Succeeded", "Failed", "Total", "Coverage"]);
    expect(table.rows[0]!.cells.map((cell) => cell.text)).toEqual(["$4", "$1", "$5", "6 of 8 calls known"]);
    expect(table.annotations).toEqual([
      { key: "m", header: "Measured", text: "$3" },
      { key: "n", header: "Left out", text: "Two rows are hidden." },
    ]);
  });
});
