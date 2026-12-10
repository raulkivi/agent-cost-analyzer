// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { bandLayout, type BandLayout, type BandOptions } from "./band.js";

const base: BandOptions = { count: 4, width: 100 };

const numbersOf = (layout: BandLayout): number[] => [
  layout.step,
  layout.contentWidth,
  layout.barWidth,
  ...layout.bands.flatMap((span) => [span.x, span.width]),
  ...layout.bars.flatMap((span) => [span.x, span.width]),
];

const hasNegativeZero = (values: readonly number[]): boolean => values.some((value) => Object.is(value, -0));

describe("bandLayout required cases (spec 6.3)", () => {
  it("TrendColumns at 900 px", () => {
    const layout = bandLayout({ count: 2, width: 852, barInset: 6, maxBar: 24 });
    expect(layout.step).toBe(426);
    expect(layout.contentWidth).toBe(852);
    expect(layout.barWidth).toBe(24);
    expect(layout.bands).toEqual([
      { x: 0, width: 426 },
      { x: 426, width: 426 },
    ]);
    expect(layout.bars[0]).toEqual({ x: 201, width: 24 });
    expect(layout.bars[1]?.x).toBe(627);
    expect(layout.bars[1]?.width).toBe(24);
  });

  it("chat DailyChart", () => {
    const layout = bandLayout({ count: 7, width: 532, barFraction: 0.7, minBar: 1, maxBar: 48 });
    expect(layout.step).toBe(76);
    expect(layout.contentWidth).toBe(532);
    expect(layout.barWidth).toBe(48);
    expect(layout.bars[0]?.x).toBe(14);
    expect(layout.bars).toHaveLength(7);
    expect(layout.bands).toHaveLength(7);
  });

  it("chat TurnChart", () => {
    const layout = bandLayout({ count: 60, width: 536, barFraction: 0.7, minBar: 0.5, maxBar: 14 });
    const step = 536 / 60;
    expect(layout.step).toBe(step);
    expect(layout.barWidth).toBe((536 / 60) * 0.7);
    expect(layout.bands[59]?.x).toBe(59 * step);
    expect(layout.bars[59]?.x).toBe(59 * step + (step - layout.barWidth) / 2);
  });

  it("scrolling: minStep wins over width / count", () => {
    const layout = bandLayout({ count: 30, width: 200, minStep: 14 });
    expect(layout.step).toBe(14);
    expect(layout.contentWidth).toBe(420);
    expect(layout.bands[29]).toEqual({ x: 406, width: 14 });
  });

  it("bar wider than the step is capped at the step", () => {
    const layout = bandLayout({ count: 10, width: 10, minBar: 4 });
    expect(layout.step).toBe(1);
    expect(layout.barWidth).toBe(1);
    expect(layout.bars[3]).toEqual({ x: 3, width: 1 });
  });

  it("count 0 gives all zeros and empty arrays", () => {
    const layout = bandLayout({ count: 0, width: 100 });
    expect(layout.step).toBe(0);
    expect(layout.contentWidth).toBe(0);
    expect(layout.barWidth).toBe(0);
    expect(layout.bands).toEqual([]);
    expect(layout.bars).toEqual([]);
    expect(hasNegativeZero(numbersOf(layout))).toBe(false);
    expect(Object.is(layout.step, 0)).toBe(true);
    expect(Object.is(layout.contentWidth, 0)).toBe(true);
    expect(Object.is(layout.barWidth, 0)).toBe(true);
  });
});

describe("bandLayout rules (spec 6.3)", () => {
  it("defaults: barFraction 1, barInset 0, minBar 0, maxBar 1e4, minStep 0", () => {
    const layout = bandLayout({ count: 4, width: 100 });
    expect(layout.step).toBe(25);
    expect(layout.barWidth).toBe(25);
    expect(layout.bars).toEqual(layout.bands);
  });

  it("default maxBar of 1e4 caps a wide bar", () => {
    const layout = bandLayout({ count: 1, width: 1e6 });
    expect(layout.step).toBe(1e6);
    expect(layout.barWidth).toBe(1e4);
    expect(layout.bars[0]).toEqual({ x: (1e6 - 1e4) / 2, width: 1e4 });
  });

  it("barWidth is 0 (not negative, not -0) when the inset swallows the bar", () => {
    const layout = bandLayout({ count: 2, width: 10, barInset: 100 });
    expect(layout.step).toBe(5);
    expect(Object.is(layout.barWidth, 0)).toBe(true);
    expect(layout.bars[0]).toEqual({ x: 2.5, width: 0 });
    expect(layout.bars[1]).toEqual({ x: 7.5, width: 0 });
    expect(hasNegativeZero(numbersOf(layout))).toBe(false);
  });

  it("minBar lifts a thin bar", () => {
    const layout = bandLayout({ count: 2, width: 100, barFraction: 0.01, minBar: 3 });
    expect(layout.barWidth).toBe(3);
    expect(layout.bars[0]?.x).toBe(23.5);
  });

  it("bands[i].x is i x step, computed per band and never by adding steps up", () => {
    const layout = bandLayout({ count: 100, width: 10 });
    expect(layout.step).toBe(0.1);
    layout.bands.forEach((band, index) => {
      expect(band.x).toBe(index * 0.1);
      expect(band.width).toBe(0.1);
    });
  });

  it("a single band spans the whole width", () => {
    const layout = bandLayout({ count: 1, width: 80, barFraction: 0.5 });
    expect(layout.bands).toEqual([{ x: 0, width: 80 }]);
    expect(layout.bars).toEqual([{ x: 20, width: 40 }]);
  });

  it("width / count above minStep keeps width / count", () => {
    const layout = bandLayout({ count: 4, width: 100, minStep: 10 });
    expect(layout.step).toBe(25);
    expect(layout.contentWidth).toBe(100);
  });
});

describe("bandLayout argument checks (spec 6.3 bounds, general rules 1 and 2)", () => {
  const invalidValues: ReadonlyArray<{ arg: keyof BandOptions; values: readonly number[] }> = [
    { arg: "count", values: [10001, 1.5, 0.5, -1, 1e20, -1e20, Number.NaN, Infinity, -Infinity] },
    { arg: "width", values: [0, -1, -1e-9, 1e6 + 1, 1e20, -1e20, Number.NaN, Infinity, -Infinity] },
    { arg: "minStep", values: [-1, -0.001, 10000.5, 10001, 1e20, -1e20, Number.NaN, Infinity, -Infinity] },
    { arg: "barFraction", values: [0, -1, -0.001, 1.0000001, 2, 1e20, -1e20, Number.NaN, Infinity, -Infinity] },
    { arg: "barInset", values: [-1, -0.001, 10000.5, 10001, 1e20, -1e20, Number.NaN, Infinity, -Infinity] },
    { arg: "minBar", values: [-1, -0.001, 10000.5, 10001, 1e20, -1e20, Number.NaN, Infinity, -Infinity] },
    { arg: "maxBar", values: [-1, -0.001, 10000.5, 10001, 1e20, -1e20, Number.NaN, Infinity, -Infinity] },
  ];

  const invalidCases = invalidValues.flatMap(({ arg, values }) =>
    values.map((value) => ({
      title: `${arg} = ${String(value)} throws a RangeError that names ${arg}`,
      arg,
      options: { ...base, [arg]: value } as BandOptions,
    })),
  );

  it.each(invalidCases)("$title", ({ arg, options }) => {
    expect(() => bandLayout(options)).toThrow(RangeError);
    expect(() => bandLayout(options)).toThrow(new RegExp(arg));
  });

  const validCases: ReadonlyArray<{ title: string; options: BandOptions }> = [
    { title: "count 0", options: { count: 0, width: 100 } },
    { title: "count 1", options: { count: 1, width: 100 } },
    { title: "count 9999", options: { count: 9999, width: 100 } },
    { title: "count 10000", options: { count: 10000, width: 100 } },
    { title: "width 1e6", options: { count: 3, width: 1e6 } },
    { title: "width 0.001", options: { count: 3, width: 0.001 } },
    { title: "minStep 0", options: { ...base, minStep: 0 } },
    { title: "minStep 1e4", options: { ...base, minStep: 1e4 } },
    { title: "count 10000 with minStep 1e4", options: { count: 10000, width: 100, minStep: 1e4 } },
    { title: "barFraction 1", options: { ...base, barFraction: 1 } },
    { title: "barFraction 0.001", options: { ...base, barFraction: 0.001 } },
    { title: "barInset 0", options: { ...base, barInset: 0 } },
    { title: "barInset 1e4", options: { ...base, barInset: 1e4 } },
    { title: "minBar 0", options: { ...base, minBar: 0 } },
    { title: "minBar 1e4 with the default maxBar", options: { ...base, minBar: 1e4 } },
    { title: "maxBar equal to minBar", options: { ...base, minBar: 3, maxBar: 3 } },
    { title: "maxBar 1e4", options: { ...base, maxBar: 1e4 } },
    { title: "minBar 1e4 with maxBar 1e4", options: { ...base, minBar: 1e4, maxBar: 1e4 } },
  ];

  it.each(validCases)("accepts $title (inside the bound)", ({ options }) => {
    expect(() => bandLayout(options)).not.toThrow();
  });

  it("maxBar 2 with minBar 3 throws a RangeError naming maxBar", () => {
    const options: BandOptions = { ...base, minBar: 3, maxBar: 2 };
    expect(() => bandLayout(options)).toThrow(RangeError);
    expect(() => bandLayout(options)).toThrow(/maxBar/);
  });

  it("maxBar just below minBar throws", () => {
    expect(() => bandLayout({ ...base, minBar: 3, maxBar: 2.999 })).toThrow(RangeError);
  });

  it.each([
    { title: "count 0 with width 0", options: { count: 0, width: 0 } as BandOptions, arg: "width" },
    { title: "count 0 with width NaN", options: { count: 0, width: Number.NaN } as BandOptions, arg: "width" },
    { title: "count 0 with width 1e20", options: { count: 0, width: 1e20 } as BandOptions, arg: "width" },
    { title: "count 0 with barFraction 2", options: { count: 0, width: 10, barFraction: 2 } as BandOptions, arg: "barFraction" },
    { title: "count 0 with maxBar below minBar", options: { count: 0, width: 10, minBar: 3, maxBar: 2 } as BandOptions, arg: "maxBar" },
  ])("every argument is checked first, even when count is 0: $title", ({ options, arg }) => {
    expect(() => bandLayout(options)).toThrow(RangeError);
    expect(() => bandLayout(options)).toThrow(new RegExp(arg));
  });

  const orderCases: ReadonlyArray<{ title: string; options: BandOptions; first: string; second: string }> = [
    { title: "count before width", options: { count: -1, width: 0 }, first: "count", second: "width" },
    { title: "width before minStep", options: { count: 3, width: 0, minStep: -1 }, first: "width", second: "minStep" },
    { title: "minStep before barFraction", options: { count: 3, width: 9, minStep: -1, barFraction: 0 }, first: "minStep", second: "barFraction" },
    { title: "barFraction before barInset", options: { count: 3, width: 9, barFraction: 0, barInset: -1 }, first: "barFraction", second: "barInset" },
    { title: "barInset before minBar", options: { count: 3, width: 9, barInset: -1, minBar: -1 }, first: "barInset", second: "minBar" },
  ];

  it.each(orderCases)("checks in signature order: $title", ({ options, first, second }) => {
    expect(() => bandLayout(options)).toThrow(RangeError);
    expect(() => bandLayout(options)).toThrow(new RegExp(`\\b${first}\\b`));
    expect(() => bandLayout(options)).not.toThrow(new RegExp(`\\b${second}\\b`));
  });

  it("checks minBar before maxBar", () => {
    expect(() => bandLayout({ ...base, minBar: -1, maxBar: 1e5 })).toThrow(/minBar/);
    expect(() => bandLayout({ ...base, minBar: Number.NaN, maxBar: Number.NaN })).toThrow(/minBar/);
  });
});

describe("bandLayout properties", () => {
  // `+ 0` turns a generated -0 into 0: general rule 4 outranks any "unchanged" wording.
  const double = (min: number, max: number) => fc.double({ min, max, noNaN: true }).map((value) => value + 0);

  const sortedPair = fc.tuple(double(0, 1e4), double(0, 1e4)).map(([a, b]): [number, number] => (a <= b ? [a, b] : [b, a]));

  const optionsArb = fc
    .record({
      // The 10,000 bound has its own table cases; a property over that many
      // bands per sample only makes the run slow.
      count: fc.integer({ min: 0, max: 400 }),
      width: double(1e-3, 1e6),
      minStep: double(0, 1e4),
      barFraction: double(1e-3, 1),
      barInset: double(0, 1e4),
      bar: sortedPair,
    })
    .map(
      ({ bar, ...rest }): BandOptions => ({ ...rest, minBar: bar[0], maxBar: bar[1] }),
    );

  it("follows the formulas of section 6.3 exactly", () => {
    fc.assert(
      fc.property(optionsArb, (options) => {
        const layout = bandLayout(options);
        if (options.count === 0) {
          expect(numbersOf(layout).every((value) => Object.is(value, 0))).toBe(true);
          expect(layout.bands).toHaveLength(0);
          expect(layout.bars).toHaveLength(0);
          return;
        }
        const minStep = options.minStep ?? 0;
        const barFraction = options.barFraction ?? 1;
        const barInset = options.barInset ?? 0;
        const minBar = options.minBar ?? 0;
        const maxBar = options.maxBar ?? 1e4;
        const step = Math.max(minStep, options.width / options.count);
        const barWidth = Math.min(step, Math.max(minBar, Math.min(maxBar, step * barFraction - barInset)));
        expect(layout.step).toBe(step);
        expect(layout.contentWidth).toBe(step * options.count);
        expect(layout.barWidth).toBe(barWidth + 0);
        expect(layout.bands).toHaveLength(options.count);
        expect(layout.bars).toHaveLength(options.count);
        layout.bands.forEach((band, index) => {
          expect(band.x).toBe(index * step);
          expect(band.width).toBe(step);
        });
        layout.bars.forEach((bar, index) => {
          expect(bar.x).toBe(index * step + (step - barWidth) / 2 + 0);
          expect(bar.width).toBe(barWidth + 0);
        });
      }),
    );
  });

  it("bands do not overlap and stay inside the content; bars stay inside their band", () => {
    fc.assert(
      fc.property(optionsArb, (options) => {
        const layout = bandLayout(options);
        const tolerance = 1e-12 * Math.max(1, layout.contentWidth);
        expect(layout.barWidth).toBeGreaterThanOrEqual(0);
        expect(layout.barWidth).toBeLessThanOrEqual(layout.step);
        layout.bands.forEach((band, index) => {
          expect(band.x).toBeGreaterThanOrEqual(0);
          expect(band.x + band.width).toBeLessThanOrEqual(layout.contentWidth + tolerance);
          const next = layout.bands[index + 1];
          if (next !== undefined) expect(band.x + band.width).toBeLessThanOrEqual(next.x + tolerance);
          const bar = layout.bars[index];
          expect(bar).toBeDefined();
          if (bar === undefined) return;
          expect(bar.x).toBeGreaterThanOrEqual(band.x - tolerance);
          expect(bar.x + bar.width).toBeLessThanOrEqual(band.x + band.width + tolerance);
        });
      }),
    );
  });

  it("never returns -0", () => {
    fc.assert(
      fc.property(optionsArb, (options) => {
        expect(hasNegativeZero(numbersOf(bandLayout(options)))).toBe(false);
      }),
    );
  });

  it("step is at least minStep and at least width / count", () => {
    fc.assert(
      fc.property(optionsArb, (options) => {
        if (options.count === 0) return;
        const layout = bandLayout(options);
        expect(layout.step).toBeGreaterThanOrEqual(options.minStep ?? 0);
        expect(layout.step).toBeGreaterThanOrEqual(options.width / options.count);
      }),
    );
  });
});
