// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { ScaleKit } from "../scale/contract.js";
import { provisionalScaleKit } from "../scale/provisional.js";
import { known, partial, unknown } from "../value/datum.js";
import { DAYS, daysModel } from "./fixtures.js";
import { layoutColumnsOverTime, type ColumnsFrame } from "./layout.js";
import { columnsOverTime } from "./model.js";

// 4 periods across 400 units: a 100-unit step, 40-unit bars centered in it,
// and a 100-unit value range under an 8-unit cap reserve.
const FRAME: ColumnsFrame = { width: 400, height: 108, capHeight: 8, yAxis: "data", bar: { fraction: 0.5, max: 40, min: 1 } };

describe("layoutColumnsOverTime: known, partly known and unknown periods", () => {
  const layout = layoutColumnsOverTime(daysModel(), FRAME);

  it("draws a known period as a bar from the baseline to its value", () => {
    expect(layout.slots[0]).toEqual({
      kind: "known",
      key: "2026-10-09",
      index: 0,
      band: { x: 0, y: 0, width: 100, height: 108 },
      bar: { x: 30, y: 8, width: 40, height: 100 },
      value: 5,
      idle: false,
      estimated: false,
      simulated: false,
    });
  });

  it("draws a partly known period as its known part plus a fixed-height remainder marker above it", () => {
    expect(layout.slots[1]).toEqual({
      kind: "partial",
      key: "2026-10-10",
      index: 1,
      band: { x: 100, y: 0, width: 100, height: 108 },
      bar: { x: 130, y: 58, width: 40, height: 50 },
      remainder: { x: 130, y: 50, width: 40, height: 8 },
      value: 2.5,
      coverage: { known: 21, total: 23 },
      estimated: false,
      simulated: false,
    });
  });

  it("draws an unknown period as a full-height gap, never a bar and never 0", () => {
    const slot = layout.slots[2]!;
    expect(slot).toEqual({
      kind: "unknown",
      key: "2026-10-11",
      index: 2,
      band: { x: 200, y: 0, width: 100, height: 108 },
      gap: { x: 230, y: 0, width: 40, height: 108 },
      reason: "No AI Credits recorded for these turns",
      coverage: { known: 0, total: 4 },
    });
    expect("bar" in slot).toBe(false);
    expect(layout.gaps).toEqual([{ from: 2, to: 2, keys: ["2026-10-11"], rect: { x: 230, y: 0, width: 40, height: 108 }, label: "unknown" }]);
  });

  it("draws an idle period as a known 0: a zero-height bar on the baseline", () => {
    expect(layout.slots[3]).toMatchObject({ kind: "known", idle: true, value: 0, bar: { x: 330, y: 108, width: 40, height: 0 } });
  });

  it("puts the axis on the data's maximum in data mode, and labels every column that fits", () => {
    expect(layout.domain).toEqual([0, 5]);
    expect(layout.ticks).toEqual([
      { value: 0, y: 108 },
      { value: 5, y: 8 },
    ]);
    expect(layout.baselineY).toBe(108);
    expect(layout.axisLabels).toEqual([
      { index: 0, key: "2026-10-09", label: "10-09", x: 50 },
      { index: 1, key: "2026-10-10", label: "10-10", x: 150 },
      { index: 2, key: "2026-10-11", label: "10-11", x: 250 },
      { index: 3, key: "2026-10-12", label: "10-12", x: 350 },
    ]);
    expect(layout.width).toBe(400);
    expect(layout.height).toBe(108);
  });
});

describe("layoutColumnsOverTime: the missing-data rule", () => {
  it("merges a run of unknown periods into one labeled gap", () => {
    const model = columnsOverTime({
      ...DAYS,
      columns: [
        { period: { key: "a", label: "a" }, datum: unknown("x") },
        { period: { key: "b", label: "b" }, datum: unknown("y") },
        { period: { key: "c", label: "c" }, datum: known(1) },
        { period: { key: "d", label: "d" }, datum: unknown("z") },
      ],
    });
    const { gaps } = layoutColumnsOverTime(model, FRAME);
    expect(gaps.map(({ from, to, keys, label }) => ({ from, to, keys, label }))).toEqual([
      { from: 0, to: 1, keys: ["a", "b"], label: "unknown" },
      { from: 3, to: 3, keys: ["d"], label: "unknown" },
    ]);
    expect(gaps[0]!.rect).toEqual({ x: 30, y: 0, width: 140, height: 108 });
  });

  it("does not let unknown periods set the scale: all unknown is a 0 to 1 axis with only 0 labeled", () => {
    const model = columnsOverTime({ ...DAYS, columns: [{ period: { key: "a", label: "a" }, datum: unknown("x") }] });
    const layout = layoutColumnsOverTime(model, FRAME);
    expect(layout.domain).toEqual([0, 1]);
    expect(layout.ticks.map((tick) => tick.value)).toEqual([0]);
  });

  it("reserves no cap room when no period is partly known", () => {
    const model = columnsOverTime({ ...DAYS, columns: [{ period: { key: "a", label: "a" }, datum: known(5) }] });
    const layout = layoutColumnsOverTime(model, FRAME);
    expect(layout.slots[0]).toMatchObject({ bar: { y: 0, height: 108 } });
  });

  it("gives a top below the smallest axis span (1e-15) the default axis, and still shows its bar", () => {
    const model = columnsOverTime({ ...DAYS, columns: [{ period: { key: "a", label: "a" }, datum: known(1e-20) }] });
    const layout = layoutColumnsOverTime(model, FRAME);
    expect(layout.domain).toEqual([0, 1]);
    expect(layout.ticks.map((tick) => tick.value)).toEqual([0]);
    expect(layout.slots[0]).toMatchObject({ bar: { y: 107, height: 1 } });
  });

  it("keeps a small but known figure visible at the minimum bar height", () => {
    const model = columnsOverTime({
      ...DAYS,
      columns: [
        { period: { key: "a", label: "a" }, datum: known(1000) },
        { period: { key: "b", label: "b" }, datum: known(0.001) },
      ],
    });
    const layout = layoutColumnsOverTime(model, { ...FRAME, minBarHeight: 2 });
    expect(layout.slots[1]).toMatchObject({ bar: { y: 106, height: 2 } });
  });
});

describe("layoutColumnsOverTime: axis, scrolling, reference lines and markers", () => {
  it("widens the content past the frame when the minimum step does not fit, so the renderer scrolls", () => {
    const columns = Array.from({ length: 30 }, (_, index) => ({ period: { key: `k${index}`, label: `${index}` }, datum: known(index) }));
    const layout = layoutColumnsOverTime(columnsOverTime({ ...DAYS, columns }), { width: 200, height: 100, minStep: 14 });
    expect(layout.width).toBe(420);
    expect(layout.slots[29]!.band.x).toBe(406);
  });

  it("thins the axis labels by their width and the label budget", () => {
    const columns = Array.from({ length: 14 }, (_, index) => ({ period: { key: `k${index}`, label: `10-${13 + index}` }, datum: known(index) }));
    const layout = layoutColumnsOverTime(columnsOverTime({ ...DAYS, columns }), { width: 364, height: 100, labels: { width: 36, maxLabels: 20 } });
    expect(layout.axisLabels.map((label) => label.index)).toEqual([0, 2, 4, 6, 8, 10, 12]);
  });

  it("keeps a reference line inside the axis and places markers along the periods", () => {
    const model = columnsOverTime({
      ...DAYS,
      referenceLines: [{ key: "measured", value: 10, label: "Measured" }],
      markers: [{ key: "price", position: 1.5, label: "Oct 10", description: "Price change on Oct 10", kind: "documented" }],
    });
    const layout = layoutColumnsOverTime(model, FRAME);
    expect(layout.domain).toEqual([0, 10]);
    expect(layout.referenceLines).toEqual([{ key: "measured", label: "Measured", value: 10, y: 8 }]);
    expect(layout.markers).toEqual([{ key: "price", kind: "documented", label: "Oct 10", x: 150 }]);
  });

  it("takes its nice domain and ticks from the scale kit it is given", () => {
    const kit: ScaleKit = {
      ...provisionalScaleKit,
      niceDomain: () => [0, 8],
      ticks: () => [0, 4, 8],
    };
    const layout = layoutColumnsOverTime(daysModel(), { ...FRAME, yAxis: "nice" }, kit);
    expect(layout.domain).toEqual([0, 8]);
    expect(layout.ticks).toEqual([
      { value: 0, y: 108 },
      { value: 4, y: 58 },
      { value: 8, y: 8 },
    ]);
  });

  it("lays out no columns as an empty plot", () => {
    const layout = layoutColumnsOverTime(columnsOverTime({ ...DAYS, columns: [] }), FRAME);
    expect(layout.slots).toEqual([]);
    expect(layout.gaps).toEqual([]);
    expect(layout.axisLabels).toEqual([]);
    expect(layout.width).toBe(400);
  });
});

describe("layoutColumnsOverTime: frame bounds", () => {
  it.each([
    [{ width: 0 }],
    [{ width: -10 }],
    [{ width: Number.NaN }],
    [{ width: 1e20 }],
    [{ height: 0 }],
    [{ height: Number.POSITIVE_INFINITY }],
    [{ capHeight: 60 }],
    [{ capHeight: -1 }],
    [{ tickCount: 1.5 }],
    [{ tickCount: 21 }],
    [{ minStep: -1 }],
    [{ minStep: 1e20 }],
    [{ minBarHeight: -1 }],
    [{ bar: { fraction: 0 } }],
    [{ bar: { fraction: 1.5 } }],
    [{ bar: { min: 30, max: 20 } }],
    [{ bar: { max: 0.5 } }],
    [{ labels: { maxLabels: 0 } }],
    [{ labels: { width: Number.NaN } }],
  ])("rejects %o", (override) => {
    expect(() => layoutColumnsOverTime(daysModel(), { ...FRAME, ...override } as ColumnsFrame)).toThrow(RangeError);
  });

  it("accepts a partial cap of half the plot", () => {
    expect(() => layoutColumnsOverTime(daysModel(), { ...FRAME, capHeight: 54 })).not.toThrow();
  });

  it("draws a partial figure at the top of the axis with its marker inside the plot", () => {
    const model = columnsOverTime({ ...DAYS, columns: [{ period: { key: "a", label: "a" }, datum: partial(5) }] });
    const slot = layoutColumnsOverTime(model, FRAME).slots[0]!;
    expect(slot).toMatchObject({ kind: "partial", bar: { y: 8 }, remainder: { y: 0, height: 8 } });
  });
});
