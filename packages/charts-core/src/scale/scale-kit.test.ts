// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { known } from "../value/datum.js";
import { DAYS, daysModel } from "../columns-over-time/fixtures.js";
import { layoutColumnsOverTime } from "../columns-over-time/layout.js";
import { columnsOverTime } from "../columns-over-time/model.js";
import type { ScaleKit } from "./contract.js";
import { scaleKit } from "./scale-kit.js";

describe("scaleKit", () => {
  it("satisfies the ScaleKit contract with the five scale functions", () => {
    const kit: ScaleKit = scaleKit;
    expect(Object.keys(kit).sort()).toEqual(["bandLayout", "linearScale", "niceDomain", "thinLabels", "ticks"]);
  });

  it("is the bounds-checked set: a bad argument throws a RangeError", () => {
    expect(() => scaleKit.ticks(0, Number.NaN, 4)).toThrow(RangeError);
    expect(() => scaleKit.linearScale([0, 1e20], [0, 1])).toThrow(RangeError);
    expect(() => scaleKit.bandLayout({ count: -1, width: 10 })).toThrow(RangeError);
    expect(() => scaleKit.thinLabels({ count: 3, step: 0 })).toThrow(RangeError);
  });

  it("is the default of layoutColumnsOverTime (§6.5 examples 1 and 4)", () => {
    const layout = layoutColumnsOverTime(daysModel(), { width: 400, height: 108, capHeight: 8 });
    expect(layout.domain).toEqual([0, 5]);
    expect(layout.ticks.map((tick) => tick.value)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("gives §6.5 example 6: a top of 11.69 draws the axis to 12 in steps of 2", () => {
    const model = columnsOverTime({ ...DAYS, columns: [{ period: { key: "a", label: "a" }, datum: known(11.69) }] });
    const layout = layoutColumnsOverTime(model, { width: 100, height: 100, tickCount: 4 });
    expect(layout.domain).toEqual([0, 12]);
    expect(layout.ticks.map((tick) => tick.value)).toEqual([0, 2, 4, 6, 8, 10, 12]);
  });

  it("gives §6.5 example 7: a top of 164 draws the axis to 180 with ticks every 50", () => {
    const model = columnsOverTime({ ...DAYS, columns: [{ period: { key: "a", label: "a" }, datum: known(164) }] });
    const layout = layoutColumnsOverTime(model, { width: 100, height: 100, tickCount: 4 });
    expect(layout.domain).toEqual([0, 180]);
    expect(layout.ticks.map((tick) => tick.value)).toEqual([0, 50, 100, 150]);
  });
});
