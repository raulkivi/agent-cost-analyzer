// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { layoutColumnsOverTime, type ColumnsFrame, type ColumnsLayout, type ColumnSlot } from "../columns-over-time/layout.js";
import { daysModel } from "../columns-over-time/fixtures.js";
import { checkColumnsLayout } from "./columns-layout-contract.js";
import { contractColumnsModel } from "./fixtures.js";

const FRAME: ColumnsFrame = { width: 900, height: 86, yAxis: "nice" };
const model = contractColumnsModel();
const real = layoutColumnsOverTime(model, FRAME);

// A layout with one slot replaced.
const withSlot = (layout: ColumnsLayout, index: number, slot: ColumnSlot): ColumnsLayout => ({ ...layout, slots: layout.slots.map((item, at) => (at === index ? slot : item)) });
const slotAt = (index: number) => real.slots[index]!;

describe("checkColumnsLayout on real layouts", () => {
  it("passes the contract fixture in a nice and a data frame, narrow and scrolling", () => {
    for (const frame of [FRAME, { ...FRAME, yAxis: "data" as const }, { width: 120, height: 108, minStep: 14 }]) {
      expect(checkColumnsLayout(model, layoutColumnsOverTime(model, frame))).toEqual([]);
    }
  });

  it("passes a model with no unknown and no partial period", () => {
    const plain = daysModel();
    expect(checkColumnsLayout(plain, layoutColumnsOverTime(plain, FRAME))).toEqual([]);
  });
});

describe("checkColumnsLayout fires on a broken layout", () => {
  it("L1: an unknown period drawn as a known slot with a bar", () => {
    const first = slotAt(1);
    if (first.kind !== "known") throw new Error("fixture changed");
    const broken = withSlot(real, 0, { ...first, key: slotAt(0).key, index: 0 });
    expect(checkColumnsLayout(model, broken).filter((line) => line.startsWith("L1"))).toEqual(["L1: unknown period 2026-10-01 is a known slot", "L1: unknown period 2026-10-01 has a bar"]);
  });

  it("L1: an unknown slot that also has a bar", () => {
    const first = slotAt(0);
    if (first.kind !== "unknown") throw new Error("fixture changed");
    const broken = withSlot(real, 0, { ...first, bar: { x: 0, y: 0, width: 1, height: 1 } } as unknown as ColumnSlot);
    expect(checkColumnsLayout(model, broken)).toEqual(["L1: unknown period 2026-10-01 has a bar"]);
  });

  it("L1: an unknown slot whose gap has no height", () => {
    const first = slotAt(0);
    if (first.kind !== "unknown") throw new Error("fixture changed");
    const broken = withSlot(real, 0, { ...first, gap: { ...first.gap, height: 0 } });
    expect(checkColumnsLayout(model, broken)).toEqual(["L1: the gap of 2026-10-01 has no area"]);
  });

  it("L2: an unknown slot in no gap marker", () => {
    const broken = { ...real, gaps: real.gaps.slice(1) };
    expect(checkColumnsLayout(model, broken)).toEqual(["L2: unknown slot 2026-10-01 is in 0 gap markers"]);
  });

  it("L2: an unknown slot in two gap markers", () => {
    const broken = { ...real, gaps: [...real.gaps, real.gaps[0]!] };
    expect(checkColumnsLayout(model, broken)).toEqual(["L2: unknown slot 2026-10-01 is in 2 gap markers"]);
  });

  it("L2: a gap marker with another label", () => {
    const broken = { ...real, gaps: real.gaps.map((gap) => ({ ...gap, label: "missing" as "unknown" })) };
    expect(checkColumnsLayout(model, broken)).toHaveLength(real.gaps.length);
    expect(checkColumnsLayout(model, broken)[0]).toBe('L2: a gap marker is labeled "missing", not "unknown"');
  });

  it("L3: a partial slot with no remainder area", () => {
    const part = slotAt(2);
    if (part.kind !== "partial") throw new Error("fixture changed");
    const broken = withSlot(real, 2, { ...part, remainder: { ...part.remainder, height: 0 } });
    expect(checkColumnsLayout(model, broken)).toEqual(["L3: the remainder of 2026-10-03 has no area"]);
  });

  it("L3: a remainder that leaves the plot", () => {
    const part = slotAt(2);
    if (part.kind !== "partial") throw new Error("fixture changed");
    const broken = withSlot(real, 2, { ...part, remainder: { ...part.remainder, y: -4 } });
    expect(checkColumnsLayout(model, broken)).toEqual(["L3: the remainder of 2026-10-03 leaves the plot"]);
  });

  it("L3: a remainder that does not rest on its bar", () => {
    const part = slotAt(2);
    if (part.kind !== "partial") throw new Error("fixture changed");
    const broken = withSlot(real, 2, { ...part, remainder: { ...part.remainder, y: part.bar.y } });
    expect(checkColumnsLayout(model, broken)).toEqual(["L3: the remainder of 2026-10-03 is not above its bar"]);
  });

  it("L4: a NaN and an infinity anywhere", () => {
    const broken = { ...real, ticks: real.ticks.map((tick, index) => (index === 0 ? { ...tick, y: Number.NaN } : tick)), baselineY: Number.POSITIVE_INFINITY };
    expect(checkColumnsLayout(model, broken)).toEqual(["L4: layout.baselineY is Infinity", "L4: layout.ticks[0].y is NaN"]);
  });

  it("L5: rows in another order than the slots", () => {
    const broken = { ...real, slots: [real.slots[1]!, real.slots[0]!, ...real.slots.slice(2)] };
    expect(checkColumnsLayout(model, broken).some((line) => line.startsWith("L5: table rows"))).toBe(true);
  });

  it("L5: a slot whose kind the table does not state", () => {
    const first = slotAt(1);
    if (first.kind !== "known") throw new Error("fixture changed");
    const { bar, value, idle, estimated, simulated, ...rest } = first;
    const asPartial: ColumnSlot = { ...rest, kind: "partial", bar, remainder: { x: bar.x, y: Math.max(0, bar.y - 8), width: bar.width, height: Math.min(8, bar.y) }, value, estimated, simulated };
    void idle;
    expect(checkColumnsLayout(model, withSlot(real, 1, asPartial))).toEqual(["L5: the value cell of 2026-10-02 is known, its slot partial"]);
  });
});
