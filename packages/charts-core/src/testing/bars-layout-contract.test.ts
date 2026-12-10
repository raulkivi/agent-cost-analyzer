// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { layoutBars, type BarSlot, type BarsFrame, type BarsLayout } from "../bars/layout.js";
import { checkBarsLayout } from "./columns-layout-contract.js";
import { contractBarsModel, contractReferenceBarsModel } from "./fixtures.js";

const FRAME: BarsFrame = { width: 100, rowHeight: 24, barHeight: 16, axis: "data" };
const model = contractBarsModel();
const real = layoutBars(model, FRAME);
const withSlot = (layout: BarsLayout, index: number, slot: BarSlot): BarsLayout => ({ ...layout, slots: layout.slots.map((item, at) => (at === index ? slot : item)) });
const slotAt = (index: number) => real.slots[index]!;

describe("checkBarsLayout on real layouts", () => {
  it("passes the bars fixture in every axis mode and a narrow frame", () => {
    for (const frame of [FRAME, { ...FRAME, axis: "nice" as const }, { ...FRAME, axis: "none" as const, minTop: 1 }, { width: 12, capWidth: 2, gapWidth: 3 }]) {
      expect(checkBarsLayout(model, layoutBars(model, frame))).toEqual([]);
    }
    expect(real.slots.map((slot) => slot.kind)).toEqual(["unknown", "known", "partial", "known", "unknown", "unknown", "partial", "unknown"]);
  });
});

describe("checkBarsLayout fires on a broken layout", () => {
  it("L1: an unknown row with a bar", () => {
    const first = slotAt(0);
    if (first.kind !== "unknown") throw new Error("fixture changed");
    const broken = withSlot(real, 0, { ...first, bar: { x: 0, y: 0, width: 1, height: 1 } } as unknown as BarSlot);
    expect(checkBarsLayout(model, broken)).toEqual(["L1: unknown row lost-first has a bar"]);
  });

  it("L1: an unknown row whose gap has no width", () => {
    const first = slotAt(0);
    if (first.kind !== "unknown") throw new Error("fixture changed");
    expect(checkBarsLayout(model, withSlot(real, 0, { ...first, gap: { ...first.gap, width: 0 } }))).toEqual(["L1: the gap of lost-first has no area"]);
  });

  it("L2: an unknown row in no gap marker", () => {
    expect(checkBarsLayout(model, { ...real, gaps: real.gaps.slice(1) })).toEqual(["L2: unknown slot lost-first is in 0 gap markers"]);
  });

  it("L3: a remainder that is not after its bar", () => {
    const part = slotAt(2);
    if (part.kind !== "partial") throw new Error("fixture changed");
    const broken = withSlot(real, 2, { ...part, remainder: { ...part.remainder, x: 0 } });
    expect(checkBarsLayout(model, broken)).toEqual(["L3: the remainder of git is not after its bar"]);
  });

  it("L3: a remainder that leaves the plot", () => {
    const part = slotAt(2);
    if (part.kind !== "partial") throw new Error("fixture changed");
    const broken = withSlot(real, 2, { ...part, remainder: { ...part.remainder, x: real.width } });
    expect(checkBarsLayout(model, broken)).toEqual(["L3: the remainder of git leaves the plot"]);
  });

  it("L4: a NaN anywhere", () => {
    const broken = { ...real, ticks: real.ticks.map((tick, index) => (index === 0 ? { ...tick, x: Number.NaN } : tick)) };
    expect(checkBarsLayout(model, broken)).toEqual(["L4: layout.ticks[0].x is NaN"]);
  });

  it("L5: rows in another order than the slots", () => {
    const broken = { ...real, slots: [real.slots[1]!, real.slots[0]!, ...real.slots.slice(2)] };
    expect(checkBarsLayout(model, broken).some((line) => line.startsWith("L5: table rows"))).toBe(true);
  });

  it("L6: a segment for an unknown part, and one that leaves its bar", () => {
    const part = slotAt(2);
    if (part.kind !== "partial") throw new Error("fixture changed");
    const extra = { series: "error", kind: "known" as const, value: 1, rect: part.bar };
    expect(checkBarsLayout(model, withSlot(real, 2, { ...part, segments: [...part.segments, extra] }))[0]).toBe("L6: git should have segments [success:known, unknown:known], has [success:known, unknown:known, error:known]");
    const whole = slotAt(1);
    if (whole.kind !== "known") throw new Error("fixture changed");
    const [first, ...rest] = whole.segments;
    const moved = withSlot(real, 1, { ...whole, segments: [{ ...first!, rect: { ...first!.rect, x: first!.rect.x + 50 } }, ...rest] });
    expect(checkBarsLayout(model, moved)).toEqual(["L6: the success segment of npm leaves its bar"]);
  });
});

// L7: a reference line is laid out once, in the model's order, inside the plot.
describe("checkBarsLayout on reference lines", () => {
  const withLines = contractReferenceBarsModel();
  const frame: BarsFrame = { width: 100, rowHeight: 40, barHeight: 18, axis: "nice", tickCount: 5 };
  const laid = layoutBars(withLines, frame);

  it("passes the reference fixture, whose line is what the nice axis spans", () => {
    expect(checkBarsLayout(withLines, laid)).toEqual([]);
    expect(laid.referenceLines.map((line) => line.key)).toEqual(["measured"]);
    expect(laid.domain).toEqual([0, 5]);
  });

  it("L7: a reference line the layout lacks, one it adds, and one outside the plot", () => {
    expect(checkBarsLayout(withLines, { ...laid, referenceLines: [] })).toEqual(["L7: reference line measured is not in the layout"]);
    expect(checkBarsLayout(withLines, { ...laid, referenceLines: [...laid.referenceLines, { key: "extra", label: "Extra", value: 1, x: 5 }] })).toEqual(["L7: the layout has reference lines [measured, extra], the model [measured]"]);
    expect(checkBarsLayout(withLines, { ...laid, referenceLines: laid.referenceLines.map((line) => ({ ...line, x: laid.width + 1 })) })).toEqual(["L7: reference line measured is outside the plot"]);
  });
});
