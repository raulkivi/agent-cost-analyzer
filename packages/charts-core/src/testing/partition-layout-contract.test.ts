// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { layoutPartition, type PartitionFrame, type PartitionLayout, type PartitionSlot } from "../partition/layout.js";
import { partition } from "../partition/model.js";
import { partial, unknown } from "../value/datum.js";
import { checkPartitionLayout } from "./partition-layout-contract.js";
import { contractPartitionModel } from "./fixtures.js";

const FRAME: PartitionFrame = { width: 100, height: 10, gapWidth: 8 };
const model = contractPartitionModel();
const real = layoutPartition(model, FRAME);
const withSlot = (layout: PartitionLayout, index: number, slot: PartitionSlot): PartitionLayout => ({ ...layout, slots: layout.slots.map((item, at) => (at === index ? slot : item)) });
const slotAt = (index: number) => real.slots[index]!;

describe("checkPartitionLayout on real layouts", () => {
  it("passes the fixture in several frames, and a partition of one unknown part and one with nothing known", () => {
    for (const frame of [FRAME, { width: 12, gapWidth: 3 }, { width: 1e6, height: 1e4 }]) {
      expect(checkPartitionLayout(model, layoutPartition(model, frame))).toEqual([]);
    }
    const lost = partition({ title: "t", unit: "tokens", partLabel: "Part", valueLabel: "Tokens", total: unknown("not recorded"), parts: [{ key: "a", label: "A", datum: unknown("x") }] });
    expect(checkPartitionLayout(lost, layoutPartition(lost, FRAME))).toEqual([]);
    expect(real.slots.map((slot) => slot.kind)).toEqual(["known", "unknown", "known", "known", "unknown", "known"]);
  });
});

describe("checkPartitionLayout fires on a broken layout", () => {
  it("L1: an unknown part with a segment", () => {
    const lost = slotAt(1);
    if (lost.kind !== "unknown") throw new Error("fixture changed");
    expect(checkPartitionLayout(model, withSlot(real, 1, { ...lost, rect: { x: 0, y: 0, width: 1, height: 1 } } as unknown as PartitionSlot))).toEqual(["L1: unknown part tools has a segment"]);
  });

  it("L1: an unknown part whose marker has no width, and a known part drawn as unknown", () => {
    const lost = slotAt(1);
    if (lost.kind !== "unknown") throw new Error("fixture changed");
    expect(checkPartitionLayout(model, withSlot(real, 1, { ...lost, gap: { ...lost.gap, width: 0 } }))).toEqual(["L1: the gap of tools has no area"]);
    expect(checkPartitionLayout(model, withSlot(real, 0, { ...lost, key: "instructions", index: 0 })).some((line) => line.startsWith("L1: known part instructions is an unknown slot"))).toBe(true);
  });

  it("L2: an unknown part in no marker, a second marker and a wrong label", () => {
    expect(checkPartitionLayout(model, { ...real, gaps: [] })).toEqual(["L2: unknown slot tools is in 0 gap markers", "L2: unknown slot mcp is in 0 gap markers"]);
    expect(checkPartitionLayout(model, { ...real, gaps: [...real.gaps, ...real.gaps] }).some((line) => line.startsWith("L2: 2 gap markers"))).toBe(true);
    expect(checkPartitionLayout(model, { ...real, gaps: real.gaps.map((gap) => ({ ...gap, label: "missing" as "unknown" })) })).toEqual(['L2: a gap marker is labeled "missing", not "unknown"']);
  });

  it("L4: a NaN anywhere", () => {
    const first = slotAt(0);
    if (first.kind !== "known") throw new Error("fixture changed");
    expect(checkPartitionLayout(model, withSlot(real, 0, { ...first, rect: { ...first.rect, width: Number.NaN } }))[0]).toBe("L4: layout.slots[0].rect.width is NaN");
  });

  it("L5: slots in another order than the table's rows", () => {
    const broken = { ...real, slots: [real.slots[2]!, real.slots[0]!, ...real.slots.slice(3)] };
    expect(checkPartitionLayout(model, broken).some((line) => line.startsWith("L5: table rows"))).toBe(true);
  });

  it("L8: a marker before the known segments, and one that leaves the bar", () => {
    const early = { ...real, gaps: real.gaps.map((gap) => ({ ...gap, rect: { ...gap.rect, x: 10 } })) };
    expect(checkPartitionLayout(model, early)).toEqual(["L8: the gap marker is not after the known segments"]);
    const out = { ...real, gaps: real.gaps.map((gap) => ({ ...gap, rect: { ...gap.rect, x: real.width } })) };
    expect(checkPartitionLayout(model, out)).toEqual(["L8: the gap marker leaves the bar"]);
  });

  it("L9: a gap between segments, and shares that do not add up", () => {
    const second = slotAt(2);
    if (second.kind !== "known") throw new Error("fixture changed");
    expect(checkPartitionLayout(model, withSlot(real, 2, { ...second, rect: { ...second.rect, x: second.rect.x + 5 } })).some((line) => line.startsWith("L9: the segment empty starts at"))).toBe(true);
    const first = slotAt(0);
    if (first.kind !== "known") throw new Error("fixture changed");
    expect(checkPartitionLayout(model, withSlot(real, 0, { ...first, share: first.share + 1 }))).toEqual(["L9: the shares add up to 101, not 100"]);
  });
});

describe("contractPartitionModel", () => {
  it("has a known total, a run of unknown parts, a part of 0 and a remainder", () => {
    expect(model.rows.map((row) => `${row.key}:${row.datum.kind}`)).toEqual(["instructions:known", "tools:unknown", "empty:known", "skills:known", "mcp:unknown", "other:known"]);
    expect(model.total).toEqual(partial(1000, { coverage: { known: 3, total: 5 } }));
  });
});
