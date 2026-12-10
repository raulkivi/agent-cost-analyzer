// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { layoutWaterfall, type WaterfallLayout, type WaterfallSlot } from "../waterfall/layout.js";
import { contractKnownWaterfallModel, contractWaterfallModel } from "./fixtures.js";
import { checkWaterfallLayout } from "./waterfall-layout-contract.js";

const FRAME = { width: 464, height: 188 };
const model = contractWaterfallModel();
const real = layoutWaterfall(model, FRAME);
const withSlot = (layout: WaterfallLayout, index: number, slot: WaterfallSlot): WaterfallLayout => ({ ...layout, slots: layout.slots.map((item, at) => (at === index ? slot : item)) });

describe("checkWaterfallLayout on real layouts", () => {
  it("passes both fixtures", () => {
    expect(checkWaterfallLayout(model, real)).toEqual([]);
    expect(checkWaterfallLayout(contractKnownWaterfallModel(), layoutWaterfall(contractKnownWaterfallModel(), FRAME))).toEqual([]);
    expect(real.slots.map((slot) => slot.kind)).toEqual(["partial", "known", "unknown", "unknown", "known", "known", "known"]);
  });
});

describe("checkWaterfallLayout fires on a broken layout", () => {
  it("L1: an unknown step drawn as known", () => {
    const price = real.slots[2]!;
    const broken = withSlot(real, 2, { ...price, kind: "known", bar: null, from: null, to: null, value: 0, direction: "level", estimated: false, simulated: false } as WaterfallSlot);
    expect(checkWaterfallLayout(model, broken)).toContain("L1: unknown step price is a known slot");
  });

  it("L3: a partly known total whose remainder is under its bar", () => {
    const first = real.slots[0]!;
    if (first.kind !== "partial") throw new Error("fixture changed");
    const broken = withSlot(real, 0, { ...first, remainder: { ...first.remainder, y: first.bar.y + 1 } });
    expect(checkWaterfallLayout(model, broken)).toEqual(["L3: the remainder of a is not above its bar"]);
  });

  it("L8: an effect that does not move by its value", () => {
    const other = real.slots[4]!;
    if (other.kind !== "known") throw new Error("fixture changed");
    const broken = withSlot(real, 4, { ...other, from: 120 });
    expect(checkWaterfallLayout(model, broken)).toEqual(["L8: effect other moves from 120 to 100, not by -10"]);
  });

  it("L8: a connector at a level the steps do not share", () => {
    const broken = { ...real, connectors: real.connectors.map((link) => ({ ...link, value: link.value + 5 })) };
    expect(checkWaterfallLayout(model, broken)).toContain("L8: the connector from step 4 to 5 is not at the level the first ends and the next starts on");
  });
});
