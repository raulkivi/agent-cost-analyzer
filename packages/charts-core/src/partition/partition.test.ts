// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { known, partial, unknown, type Datum } from "../value/datum.js";
import { layoutPartition } from "./layout.js";
import { partition, partitionSummary, type PartitionInput } from "./model.js";
import { partitionTable } from "./table.js";

const part = (key: string, datum: Datum) => ({ key, label: key.toUpperCase(), datum });
const INPUT: PartitionInput = {
  title: "System prompt",
  unit: "tokens",
  partLabel: "Component",
  valueLabel: "Tokens",
  total: known(1000),
  parts: [part("instructions", known(600)), part("tools", unknown("The log does not name the tool definitions")), part("empty", known(0)), part("skills", known(150))],
};
const FRAME = { width: 100, height: 10, gapWidth: 8 };
const round = (value: number) => Math.round(value * 1e6) / 1e6;
const known4 = (parts: Datum[], total: Datum = known(1000)) => partition({ ...INPUT, total, parts: parts.map((datum, index) => part(`p${index}`, datum)) });

describe("partition: the model", () => {
  it("adds an Other row for the known total minus the known parts, after the parts", () => {
    const model = partition(INPUT);
    expect(model.rows.map((row) => [row.key, row.datum.kind])).toEqual([["instructions", "known"], ["tools", "unknown"], ["empty", "known"], ["skills", "known"], ["other", "known"]]);
    expect(model.rows[4]!.datum).toEqual(known(250));
  });

  it("has no Other row when the parts fill the total, or exceed it", () => {
    expect(partition({ ...INPUT, total: known(750) }).rows.map((row) => row.key)).not.toContain("other");
    expect(partition({ ...INPUT, total: known(100) }).rows.map((row) => row.key)).not.toContain("other");
  });

  it("reads the total as partly known, with a component count, when a component is unknown", () => {
    expect(partition(INPUT).total).toEqual(partial(1000, { coverage: { known: 3, total: 4 } }));
    expect(partition({ ...INPUT, total: known(100) }).total).toEqual(partial(750, { coverage: { known: 3, total: 4 } }));
  });

  it("keeps a known total known when every component is known", () => {
    expect(known4([known(400), known(300)]).total).toEqual(known(1000));
  });

  it("sums the known components when the total is unknown", () => {
    const total = unknown("not recorded");
    expect(known4([known(400), known(300)], total).total).toEqual(known(700));
    expect(known4([known(400), unknown("x")], total).total).toEqual(partial(400, { coverage: { known: 1, total: 2 } }));
    expect(known4([unknown("x"), unknown("y")], total).total).toEqual(unknown("not recorded"));
    expect(known4([], total).total).toEqual(unknown("not recorded"));
  });

  it("is a partial floor with no count when no component is known but the total is", () => {
    expect(known4([unknown("x")]).total).toEqual(partial(1000));
  });

  it("refuses a negative or partial component, a negative total, a repeated, empty or reserved key", () => {
    expect(() => known4([known(-1)])).toThrow(RangeError);
    expect(() => known4([partial(5)])).toThrow(RangeError);
    expect(() => known4([known(1)], known(-5))).toThrow(RangeError);
    expect(() => partition({ ...INPUT, parts: [part("a", known(1)), part("a", known(2))] })).toThrow(RangeError);
    expect(() => partition({ ...INPUT, parts: [part(" ", known(1))] })).toThrow(RangeError);
    expect(() => partition({ ...INPUT, parts: [part("other", known(1))] })).toThrow(RangeError);
    expect(() => partition({ ...INPUT, title: "" })).toThrow(RangeError);
  });

  it("summarizes the components, Other excluded", () => {
    const summary = partitionSummary(partition(INPUT));
    expect([summary.count, summary.knownCount, summary.unknownCount]).toEqual([4, 3, 1]);
  });
});

describe("partition: the layout", () => {
  const layout = layoutPartition(partition(INPUT), FRAME);

  it("sizes the segments by value over the span, leaving the gap's width free", () => {
    expect(layout.domain).toEqual([0, 1000]);
    const widths = layout.slots.map((slot) => (slot.kind === "known" ? [slot.key, round(slot.rect.x), round(slot.rect.width)] : [slot.key]));
    expect(widths).toEqual([["instructions", 0, 55.2], ["tools"], ["empty", 55.2, 0], ["skills", 55.2, 13.8], ["other", 69, 23]]);
  });

  it("puts one gap marker after the known segments, labeled unknown, holding every unknown component", () => {
    expect(layout.gaps).toEqual([{ from: 1, to: 1, keys: ["tools"], rect: { x: 92, y: 0, width: 8, height: 10 }, label: "unknown" }]);
    const both = layoutPartition(known4([known(10), unknown("x"), unknown("y")], known(100)), FRAME);
    expect(both.gaps.map((gap) => gap.keys)).toEqual([["p1", "p2"]]);
  });

  it("uses the whole width and has no gap when every component is known", () => {
    const whole = layoutPartition(known4([known(400), known(600)]), FRAME);
    expect(whole.gaps).toEqual([]);
    expect(whole.slots.map((slot) => (slot.kind === "known" ? round(slot.rect.width) : -1))).toEqual([40, 60]);
  });

  it("rounds shares to one decimal and makes them add up to 100.0", () => {
    const thirds = layoutPartition(known4([known(1), known(1), known(1)], known(3)), FRAME);
    const shares = thirds.slots.map((slot) => (slot.kind === "known" ? slot.share : 0));
    expect(shares).toEqual([33.4, 33.3, 33.3]);
    expect(layout.slots.flatMap((slot) => (slot.kind === "known" ? [slot.share] : [])).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 9);
  });

  it("draws only the gap when nothing is known, and nothing when there are no components", () => {
    const none = layoutPartition(known4([unknown("x")], unknown("n")), FRAME);
    expect(none.gaps[0]!.rect).toEqual({ x: 0, y: 0, width: 8, height: 10 });
    expect(layoutPartition(known4([], known(0)), FRAME).slots).toEqual([]);
  });

  it("takes the span from the known parts when they exceed the total, with no Other", () => {
    const over = layoutPartition(known4([known(600), known(400)], known(500)), FRAME);
    expect(over.domain).toEqual([0, 1000]);
    expect(over.slots.map((slot) => (slot.kind === "known" ? slot.share : 0))).toEqual([60, 40]);
  });

  it("refuses a frame out of range before drawing anything", () => {
    const model = partition(INPUT);
    for (const bad of [{ width: 0 }, { width: -1 }, { width: Number.NaN }, { width: 2e6 }, { width: 100, height: 0 }, { width: 100, height: 1e20 }, { width: 100, gapWidth: 0 }, { width: 100, gapWidth: 101 }]) {
      expect(() => layoutPartition(model, bad), JSON.stringify(bad)).toThrow(RangeError);
    }
  });

  it("copes with the largest figures", () => {
    const huge = layoutPartition(known4([known(5e14), known(5e14)], known(1e15)), FRAME);
    expect(huge.slots.map((slot) => (slot.kind === "known" ? round(slot.rect.width) : -1))).toEqual([50, 50]);
  });
});

describe("partition: the table twin", () => {
  const table = partitionTable(partition(INPUT), (value) => `${value} tok`);

  it("has a row per slot, with figure, share and the reason an unknown component gives", () => {
    expect(table.caption).toBe("System prompt");
    expect(table.rowHeader).toBe("Component");
    expect(table.columns).toEqual(["Tokens", "Share", "Note"]);
    expect(table.rows.map((row) => [row.key, row.header, ...row.cells.map((cell) => cell.text)])).toEqual([
      ["instructions", "INSTRUCTIONS", "600 tok", "60.0%", ""],
      ["tools", "TOOLS", "unknown", "", "The log does not name the tool definitions"],
      ["empty", "EMPTY", "0 tok", "0.0%", ""],
      ["skills", "SKILLS", "150 tok", "15.0%", ""],
      ["other", "Other", "250 tok", "25.0%", ""],
    ]);
  });

  it("totals the components as partly known with the count of components known", () => {
    expect(table.footer).toEqual({ key: "total", header: "Total", state: "partial", cells: [{ text: "1000 tok", state: "partial" }, { text: "100.0%", state: "note" }, { text: "3 of 4 components known", state: "note" }] });
  });

  it("drops the Note column when nothing needs it and writes the total as known", () => {
    const plain = partitionTable(known4([known(400), known(600)]), String);
    expect(plain.columns).toEqual(["Tokens", "Share"]);
    expect(plain.footer!.cells.map((cell) => cell.text)).toEqual(["1000", "100.0%"]);
  });
});
