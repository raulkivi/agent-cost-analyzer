// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { toTable } from "../table/to-table.js";
import { checkWaterfallLayout } from "../testing/waterfall-layout-contract.js";
import { known, partial, unknown, type Datum } from "../value/datum.js";
import { layoutWaterfall, type WaterfallSlot } from "./layout.js";
import { waterfall, waterfallSummary, waterfallValueText, type WaterfallStepInput } from "./model.js";
import { waterfallTable } from "./table.js";

// The waterfall (charts-core.md §3.5): period A's total, the effects that
// move it, period B's total. The examples are today's W24 figures.
const step = (key: string, kind: "total" | "effect", datum: Datum): WaterfallStepInput => ({ key, label: key.toUpperCase(), kind, datum });
const KNOWN = [step("a", "total", known(18240)), step("usage", "effect", known(4130)), step("price", "effect", known(-1860)), step("mix", "effect", known(610)), step("b", "total", known(21120))];
const base = { title: "Why cost changed", unit: "AI_CREDITS" as const, stepLabel: "Step", valueLabel: "AI Credits" };
const format = (value: number) => value.toFixed(2);
const FRAME = { width: 464, height: 188 };

const slot = (slots: readonly WaterfallSlot[], key: string) => slots.find((item) => item.key === key)!;

describe("waterfall model", () => {
  it("keeps the steps in order with the caption defaulting to the title", () => {
    const model = waterfall({ ...base, steps: KNOWN });
    expect(model.kind).toBe("waterfall");
    expect(model.steps.map((item) => item.key)).toEqual(["a", "usage", "price", "mix", "b"]);
    expect(model.caption).toBe("Why cost changed");
    expect(waterfall({ ...base, caption: "Effects add up", steps: KNOWN }).caption).toBe("Effects add up");
  });

  it("rejects a walk that does not start and end with a total, repeated keys, blank texts and partial effects", () => {
    expect(() => waterfall({ ...base, steps: KNOWN.slice(1) })).toThrow(RangeError);
    expect(() => waterfall({ ...base, steps: KNOWN.slice(0, -1) })).toThrow(RangeError);
    expect(() => waterfall({ ...base, steps: [KNOWN[0]!] })).toThrow(RangeError);
    expect(() => waterfall({ ...base, steps: [KNOWN[0]!, KNOWN[0]!] })).toThrow(RangeError);
    expect(() => waterfall({ ...base, title: " ", steps: KNOWN })).toThrow(RangeError);
    expect(() => waterfall({ ...base, valueLabel: "", steps: KNOWN })).toThrow(RangeError);
    expect(() => waterfall({ ...base, steps: [KNOWN[0]!, step("usage", "effect", partial(5)), KNOWN[4]!] })).toThrow(RangeError);
    expect(() => waterfall({ ...base, steps: [step("a", "total", known(-1)), KNOWN[4]!] })).toThrow(RangeError);
    expect(() => waterfall({ ...base, steps: Array.from({ length: 101 }, (_, index) => step(`s${index}`, "total", known(1))) })).toThrow(RangeError);
  });

  it("writes a total as the formatter does and an effect with its sign, zero with none", () => {
    expect(waterfallValueText(KNOWN[0]!, format)).toBe("18240.00");
    expect(waterfallValueText(KNOWN[1]!, format)).toBe("+4130.00");
    expect(waterfallValueText(KNOWN[2]!, format)).toBe("−1860.00");
    expect(waterfallValueText(step("mix", "effect", known(0)), format)).toBe("0.00");
    expect(waterfallValueText(step("mix", "effect", unknown("No price")), format)).toBe("unknown");
  });

  it("summarizes the steps for the accessible name", () => {
    const model = waterfall({ ...base, steps: [KNOWN[0]!, step("usage", "effect", unknown("No price")), KNOWN[4]!] });
    expect(waterfallSummary(model)).toMatchObject({ count: 3, unknownCount: 1, knownCount: 2 });
  });
});

describe("waterfall layout, fully known", () => {
  const layout = layoutWaterfall(waterfall({ ...base, steps: KNOWN }), FRAME);

  it("places totals on the baseline and floats each effect between the levels it moves between", () => {
    const top = 22370;
    const y = (value: number) => 188 - (value / top) * 188;
    expect(layout.domain).toEqual([0, top]);
    const usage = slot(layout.slots, "usage");
    const price = slot(layout.slots, "price");
    if (usage.kind !== "known" || price.kind !== "known") throw new Error("fixture changed");
    expect(usage).toMatchObject({ from: 18240, to: 22370, direction: "up", step: "effect" });
    expect(price).toMatchObject({ from: 22370, to: 20510, direction: "down" });
    expect(usage.bar!.y).toBe(price.bar!.y);
    expect(usage.bar!.y).toBeCloseTo(y(22370));
    expect(usage.bar!.height).toBeCloseTo(y(18240) - y(22370));
    const a = slot(layout.slots, "a");
    if (a.kind !== "known") throw new Error("fixture changed");
    expect(a.bar!.y + a.bar!.height).toBeCloseTo(188);
  });

  it("gives each step a slot as wide as today's (at most 56, 60% of the step) centered on its band", () => {
    const step = 464 / 5;
    const width = Math.min(56, step * 0.6);
    layout.slots.forEach((item, index) => {
      if (item.kind === "unknown") throw new Error("fixture changed");
      expect(item.bar!.x).toBeCloseTo(step * index + (step - width) / 2);
      expect(item.bar!.width).toBe(width);
      expect(item.band).toEqual({ x: step * index, y: 0, width: step, height: 188 });
    });
  });

  it("joins every step to the next at the level it ends on", () => {
    expect(layout.connectors.map((link) => [link.from, link.to, link.value])).toEqual([
      [0, 1, 18240],
      [1, 2, 22370],
      [2, 3, 20510],
      [3, 4, 21120],
    ]);
    const first = slot(layout.slots, "a");
    const second = slot(layout.slots, "usage");
    if (first.kind === "unknown" || second.kind === "unknown") throw new Error("fixture changed");
    expect(layout.connectors[0]).toMatchObject({ x1: first.bar!.x + first.bar!.width, x2: second.bar!.x });
  });

  it("draws a zero effect at least one unit tall and calls it level", () => {
    const flat = layoutWaterfall(waterfall({ ...base, steps: [KNOWN[0]!, step("usage", "effect", known(0)), step("b", "total", known(18240))] }), FRAME);
    expect(slot(flat.slots, "usage")).toMatchObject({ direction: "level", bar: { height: 1 } });
  });

  it("meets the layout contract", () => {
    expect(checkWaterfallLayout(waterfall({ ...base, steps: KNOWN }), layout)).toEqual([]);
  });
});

describe("waterfall layout with missing data", () => {
  // A partly known total breaks the running level, as an unknown effect does:
  // the steps after either are drawn back from the next known total.
  const steps = [
    step("a", "total", partial(80, { coverage: { known: 8, total: 10 } })),
    step("usage", "effect", known(30)),
    step("price", "effect", unknown("No price for 2 turns")),
    step("mix", "effect", unknown("No price for 2 turns")),
    step("other", "effect", known(-10)),
    step("b", "total", known(100, { coverage: { known: 10, total: 10 } })),
  ];
  const model = waterfall({ ...base, steps });
  const layout = layoutWaterfall(model, FRAME);

  it("keeps the top cap free and puts a remainder on a partly known total", () => {
    const a = slot(layout.slots, "a");
    if (a.kind !== "partial") throw new Error("expected partial");
    expect(a.remainder).toEqual({ x: a.bar.x, y: a.bar.y - 8, width: a.bar.width, height: 8 });
    // The domain top (110, other's start) sits 8 units below the plot's top.
    const other = slot(layout.slots, "other");
    if (other.kind !== "known") throw new Error("expected known");
    expect(other.bar!.y).toBeCloseTo(8);
  });

  it("draws an effect after a break back from the next known total", () => {
    expect(slot(layout.slots, "other")).toMatchObject({ from: 110, to: 100, direction: "down" });
  });

  it("leaves an effect it cannot place without a bar, never on a guessed level", () => {
    expect(slot(layout.slots, "usage")).toMatchObject({ kind: "known", from: null, to: null, bar: null, value: 30, direction: "up" });
  });

  it("draws one gap marker per run of unknown steps, each step's gap the plot's height", () => {
    expect(layout.gaps.map((gap) => [gap.from, gap.to, gap.label])).toEqual([[2, 3, "unknown"]]);
    const price = slot(layout.slots, "price");
    const mix = slot(layout.slots, "mix");
    if (price.kind !== "unknown" || mix.kind !== "unknown") throw new Error("expected unknown");
    expect(price.gap.height).toBe(188);
    expect(layout.gaps[0]!.rect).toEqual({ x: price.gap.x, y: 0, width: mix.gap.x + mix.gap.width - price.gap.x, height: 188 });
  });

  it("joins only steps whose shared level is known", () => {
    expect(layout.connectors.map((link) => [link.from, link.to, link.value])).toEqual([[4, 5, 100]]);
  });

  it("meets the layout contract", () => {
    expect(checkWaterfallLayout(model, layout)).toEqual([]);
  });

  it("gives a table with the signed effects, coverage and the reasons", () => {
    const table = waterfallTable(waterfall({ ...base, caption: "Why cost changed. Effects", steps }), format);
    expect(table.caption).toBe("Why cost changed. Effects");
    expect(table.rowHeader).toBe("Step");
    expect(table.columns).toEqual(["AI Credits", "Coverage", "Note"]);
    expect(table.rows.map((row) => [row.key, row.header, ...row.cells.map((cell) => `${cell.text}|${cell.state}`)])).toEqual([
      ["a", "A", "80.00|partial", "8 of 10 turns known|note", "|note"],
      ["usage", "USAGE", "+30.00|known", "|note", "|note"],
      ["price", "PRICE", "unknown|unknown", "|note", "No price for 2 turns|note"],
      ["mix", "MIX", "unknown|unknown", "|note", "No price for 2 turns|note"],
      ["other", "OTHER", "−10.00|known", "|note", "|note"],
      ["b", "B", "100.00|known", "all 10 turns known|note", "|note"],
    ]);
    expect(toTable(model, format).rows.map((row) => row.key)).toEqual(steps.map((item) => item.key));
  });

  it("has only the value column when every step is known", () => {
    expect(waterfallTable(waterfall({ ...base, steps: KNOWN }), format).columns).toEqual(["AI Credits"]);
  });
});

describe("waterfall frame bounds", () => {
  const model = waterfall({ ...base, steps: KNOWN });
  it("rejects a frame out of range before any arithmetic", () => {
    for (const frame of [{ width: 0, height: 10 }, { width: 1e7, height: 10 }, { width: 10, height: Number.NaN }, { width: 10, height: 10, capHeight: 6 }, { width: 10, height: 10, minBarHeight: -1 }, { width: 10, height: 10, barMax: 0 }, { width: 10, height: 10, barFraction: 1.5 }]) {
      expect(() => layoutWaterfall(model, frame)).toThrow(RangeError);
    }
  });
});
