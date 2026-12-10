// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { thinLabels, type LabelOptions } from "./labels.js";

const base: LabelOptions = { count: 3, step: 10 };

const range = (length: number, stride: number): number[] => Array.from({ length }, (_, index) => index * stride);

// Reference model: the rules of section 6.4, written out literally.
function strideOf(options: LabelOptions): number {
  const parts: number[] = [1];
  if (options.maxLabels !== undefined) parts.push(Math.ceil(options.count / options.maxLabels));
  const labelWidth = options.labelWidth ?? 0;
  if (labelWidth > 0) parts.push(Math.ceil(labelWidth / options.step));
  return Math.max(...parts);
}

function reference(options: LabelOptions): number[] {
  const stride = strideOf(options);
  const picks: number[] = [];
  if (options.keepLast !== true) {
    for (let index = 0; index < options.count; index += stride) picks.push(index);
    return picks;
  }
  if (options.count === 0) return picks;
  let index = 0;
  while (index + stride <= options.count - 1) {
    picks.push(index);
    index += stride;
  }
  picks.push(options.count - 1);
  return picks;
}

describe("thinLabels required cases (spec 6.4)", () => {
  const cases: ReadonlyArray<{ title: string; options: LabelOptions; expected: number[] }> = [
    {
      title: "TrendColumns: count 14, step 26, labelWidth 36, maxLabels 20",
      options: { count: 14, step: 26, labelWidth: 36, maxLabels: 20 },
      expected: [0, 2, 4, 6, 8, 10, 12],
    },
    {
      title: "TurnChart: count 4, step 100, labelWidth 40, keepLast",
      options: { count: 4, step: 100, labelWidth: 40, keepLast: true },
      expected: [0, 1, 2, 3],
    },
    {
      title: "TurnChart: count 0 with keepLast",
      options: { count: 0, step: 100, labelWidth: 40, keepLast: true },
      expected: [],
    },
    {
      title: "TurnChart: count 1 with keepLast",
      options: { count: 1, step: 100, labelWidth: 40, keepLast: true },
      expected: [0],
    },
    {
      title: "TurnChart: count 60, step 9, labelWidth 40, keepLast (same as selectLabelIndices(60, 9, 40))",
      options: { count: 60, step: 9, labelWidth: 40, keepLast: true },
      expected: [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 59],
    },
    {
      title: "chat DailyChart: count 30, step 88, maxLabels 6",
      options: { count: 30, step: 88, maxLabels: 6 },
      expected: [0, 5, 10, 15, 20, 25],
    },
    {
      title: "keepLast drops 10 for 11: count 12, step 1, labelWidth 5",
      options: { count: 12, step: 1, labelWidth: 5, keepLast: true },
      expected: [0, 5, 11],
    },
    {
      title: "keepLast with the last a multiple adds no duplicate: count 11, step 1, labelWidth 5",
      options: { count: 11, step: 1, labelWidth: 5, keepLast: true },
      expected: [0, 5, 10],
    },
    {
      title: "more labels than room: count 10000, step 0.01, labelWidth 36",
      options: { count: 10000, step: 0.01, labelWidth: 36 },
      expected: [0, 3600, 7200],
    },
    {
      title: "more labels than room with keepLast",
      options: { count: 10000, step: 0.01, labelWidth: 36, keepLast: true },
      expected: [0, 3600, 9999],
    },
  ];

  it.each(cases)("$title", ({ options, expected }) => {
    expect(thinLabels(options)).toEqual(expected);
  });
});

describe("thinLabels rules (spec 6.4)", () => {
  const rules: ReadonlyArray<{ title: string; options: LabelOptions; expected: number[] }> = [
    { title: "no labelWidth and no maxLabels: stride 1 keeps every index", options: { count: 5, step: 10 }, expected: [0, 1, 2, 3, 4] },
    { title: "labelWidth 0 is ignored", options: { count: 5, step: 10, labelWidth: 0 }, expected: [0, 1, 2, 3, 4] },
    { title: "a tiny labelWidth rounds up to stride 1", options: { count: 5, step: 100, labelWidth: 0.001 }, expected: [0, 1, 2, 3, 4] },
    { title: "labelWidth / step is rounded up: 5 / 2 gives stride 3", options: { count: 10, step: 2, labelWidth: 5 }, expected: [0, 3, 6, 9] },
    { title: "an exact labelWidth / step ratio is not rounded up: stride 2", options: { count: 7, step: 5, labelWidth: 10 }, expected: [0, 2, 4, 6] },
    { title: "maxLabels 1 without keepLast keeps the first only", options: { count: 10, step: 100, maxLabels: 1 }, expected: [0] },
    { title: "maxLabels equal to count keeps every index", options: { count: 6, step: 100, maxLabels: 6 }, expected: [0, 1, 2, 3, 4, 5] },
    { title: "maxLabels 4 for count 10 gives stride 3", options: { count: 10, step: 100, maxLabels: 4 }, expected: [0, 3, 6, 9] },
    {
      title: "the largest of the strides wins: labelWidth gives 3, maxLabels gives 2",
      options: { count: 100, step: 10, labelWidth: 25, maxLabels: 50 },
      expected: range(34, 3),
    },
    {
      title: "the largest of the strides wins: maxLabels gives 10, labelWidth gives 1",
      options: { count: 100, step: 10, labelWidth: 5, maxLabels: 10 },
      expected: range(10, 10),
    },
    { title: "count 1 without keepLast", options: { count: 1, step: 10, labelWidth: 500 }, expected: [0] },
    { title: "count 0 without keepLast", options: { count: 0, step: 10 }, expected: [] },
    { title: "keepLast with stride 1 keeps every index once", options: { count: 5, step: 10, keepLast: true }, expected: [0, 1, 2, 3, 4] },
    { title: "keepLast with count 2 and stride 1", options: { count: 2, step: 10, keepLast: true }, expected: [0, 1] },
    {
      title: "keepLast: the last pick sits exactly one stride before the end, so it stays",
      options: { count: 11, step: 1, labelWidth: 5, keepLast: true },
      expected: [0, 5, 10],
    },
    {
      title: "keepLast with maxLabels: count 30, stride 5 drops 25 for 29",
      options: { count: 30, step: 88, maxLabels: 6, keepLast: true },
      expected: [0, 5, 10, 15, 20, 29],
    },
  ];

  it.each(rules)("$title", ({ options, expected }) => {
    expect(thinLabels(options)).toEqual(expected);
  });

  // Literal reading of "the same picks while index + stride <= count - 1, then count - 1":
  // a first pick closer than one stride to the last is dropped too.
  const literalKeepLast: ReadonlyArray<{ title: string; options: LabelOptions; expected: number[] }> = [
    { title: "count 3, stride 5: 0 is closer than a stride to 2, so only the last remains", options: { count: 3, step: 1, labelWidth: 5, keepLast: true }, expected: [2] },
    { title: "count 5, stride 5: 0 + 5 > 4, so only the last remains", options: { count: 5, step: 1, labelWidth: 5, keepLast: true }, expected: [4] },
    { title: "count 6, stride 5: 0 + 5 <= 5 keeps 0, then the last", options: { count: 6, step: 1, labelWidth: 5, keepLast: true }, expected: [0, 5] },
    { title: "maxLabels 1 with keepLast and count 10 keeps only the last", options: { count: 10, step: 100, maxLabels: 1, keepLast: true }, expected: [9] },
  ];

  it.each(literalKeepLast)("keepLast, $title (section 6.4 rules)", ({ options, expected }) => {
    expect(thinLabels(options)).toEqual(expected);
  });

  it("count 10000 at stride 1 keeps every index and keepLast adds nothing", () => {
    const all = range(10000, 1);
    expect(thinLabels({ count: 10000, step: 1e6 })).toEqual(all);
    expect(thinLabels({ count: 10000, step: 1e6, labelWidth: 1e6, keepLast: true })).toEqual(all);
  });

  it("returns a plain array of non-negative-zero numbers", () => {
    const picks = thinLabels({ count: 12, step: 1, labelWidth: 5, keepLast: true });
    expect(Array.isArray(picks)).toBe(true);
    expect(picks.some((value) => Object.is(value, -0))).toBe(false);
    expect(Object.is(picks[0], 0)).toBe(true);
  });
});

describe("thinLabels argument checks (spec 6.4 bounds, general rules 1 and 2)", () => {
  const invalidValues: ReadonlyArray<{ arg: keyof LabelOptions; values: readonly number[] }> = [
    { arg: "count", values: [10001, 1.5, 0.5, -1, 1e20, -1e20, Number.NaN, Infinity, -Infinity] },
    { arg: "step", values: [0, -1, -1e-9, 1e6 + 1, 1e20, -1e20, Number.NaN, Infinity, -Infinity] },
    { arg: "labelWidth", values: [-1, -1e-9, 1e6 + 1, 1e20, -1e20, Number.NaN, Infinity, -Infinity] },
    { arg: "maxLabels", values: [0, -1, 0.5, 1.5, 10001, 1e20, -1e20, Number.NaN, Infinity, -Infinity] },
  ];

  const invalidCases = invalidValues.flatMap(({ arg, values }) =>
    values.map((value) => ({
      title: `${arg} = ${String(value)} throws a RangeError that names ${arg}`,
      arg,
      options: { ...base, [arg]: value } as LabelOptions,
    })),
  );

  it.each(invalidCases)("$title", ({ arg, options }) => {
    expect(() => thinLabels(options)).toThrow(RangeError);
    expect(() => thinLabels(options)).toThrow(new RegExp(arg));
  });

  const validCases: ReadonlyArray<{ title: string; options: LabelOptions }> = [
    { title: "count 0", options: { count: 0, step: 10 } },
    { title: "count 1", options: { count: 1, step: 10 } },
    { title: "count 9999", options: { count: 9999, step: 10 } },
    { title: "count 10000", options: { count: 10000, step: 10 } },
    { title: "step 1e6", options: { ...base, step: 1e6 } },
    { title: "step 0.001", options: { ...base, step: 0.001 } },
    { title: "labelWidth 0", options: { ...base, labelWidth: 0 } },
    { title: "labelWidth 1e6", options: { ...base, labelWidth: 1e6 } },
    { title: "labelWidth 1e6 with step 0.001", options: { ...base, step: 0.001, labelWidth: 1e6 } },
    { title: "maxLabels 1", options: { ...base, maxLabels: 1 } },
    { title: "maxLabels 10000", options: { ...base, maxLabels: 10000 } },
  ];

  it.each(validCases)("accepts $title (inside the bound)", ({ options }) => {
    expect(() => thinLabels(options)).not.toThrow();
  });

  it.each([
    { title: "step 0", step: 0 },
    { title: "step 1e20", step: 1e20 },
    { title: "step 100", step: 100 },
  ])("count 0 accepts $title and returns []", ({ step }) => {
    expect(thinLabels({ count: 0, step })).toEqual([]);
    expect(thinLabels({ count: 0, step, keepLast: true })).toEqual([]);
  });

  it.each([
    { title: "NaN", step: Number.NaN },
    { title: "Infinity", step: Infinity },
    { title: "-Infinity", step: -Infinity },
  ])("count 0 still rejects a non-finite step: $title", ({ step }) => {
    expect(() => thinLabels({ count: 0, step })).toThrow(RangeError);
    expect(() => thinLabels({ count: 0, step })).toThrow(/step/);
  });

  it.each([
    { title: "labelWidth NaN", options: { count: 0, step: 10, labelWidth: Number.NaN } as LabelOptions, arg: "labelWidth" },
    { title: "labelWidth -1", options: { count: 0, step: 10, labelWidth: -1 } as LabelOptions, arg: "labelWidth" },
    { title: "maxLabels 0", options: { count: 0, step: 10, maxLabels: 0 } as LabelOptions, arg: "maxLabels" },
    { title: "count 10001", options: { count: 10001, step: 10 } as LabelOptions, arg: "count" },
  ])("every argument is checked first, even when count is 0: $title", ({ options, arg }) => {
    expect(() => thinLabels(options)).toThrow(RangeError);
    expect(() => thinLabels(options)).toThrow(new RegExp(arg));
  });

  const orderCases: ReadonlyArray<{ title: string; options: LabelOptions; first: string; second: string }> = [
    { title: "count before step", options: { count: -1, step: 0 }, first: "count", second: "step" },
    { title: "step before labelWidth", options: { count: 3, step: 0, labelWidth: -1 }, first: "step", second: "labelWidth" },
    { title: "labelWidth before maxLabels", options: { count: 3, step: 1, labelWidth: -1, maxLabels: 0 }, first: "labelWidth", second: "maxLabels" },
  ];

  it.each(orderCases)("checks in signature order: $title", ({ options, first, second }) => {
    expect(() => thinLabels(options)).toThrow(RangeError);
    expect(() => thinLabels(options)).toThrow(new RegExp(`\\b${first}\\b`));
    expect(() => thinLabels(options)).not.toThrow(new RegExp(`\\b${second}\\b`));
  });
});

describe("thinLabels properties", () => {
  // `+ 0` turns a generated -0 into 0: general rule 4 outranks any "unchanged" wording.
  const double = (min: number, max: number) => fc.double({ min, max, noNaN: true }).map((value) => value + 0);

  const optionsArb = fc
    .record({
      // The 10,000 bound has its own table cases. A property over that many
      // labels per sample took over 5 s on the CI machine and timed out.
      count: fc.integer({ min: 0, max: 400 }),
      step: double(1e-3, 1e6),
      labelWidth: double(0, 1e6),
      maxLabels: fc.option(fc.integer({ min: 1, max: 400 }), { nil: undefined }),
      keepLast: fc.boolean(),
    })
    .map(({ maxLabels, ...rest }): LabelOptions => (maxLabels === undefined ? rest : { ...rest, maxLabels }));

  it("equals the reference model of the section 6.4 rules", () => {
    fc.assert(
      fc.property(optionsArb, (options) => {
        expect(thinLabels(options)).toEqual(reference(options));
      }),
    );
  });

  it("picks are strictly ascending, unique, integers within 0..count-1, never -0", () => {
    fc.assert(
      fc.property(optionsArb, (options) => {
        const picks = thinLabels(options);
        picks.forEach((pick, index) => {
          expect(Number.isInteger(pick)).toBe(true);
          expect(pick).toBeGreaterThanOrEqual(0);
          expect(pick).toBeLessThanOrEqual(options.count - 1);
          expect(Object.is(pick, -0)).toBe(false);
          const previous = picks[index - 1];
          if (previous !== undefined) expect(pick).toBeGreaterThan(previous);
        });
        expect(new Set(picks).size).toBe(picks.length);
      }),
    );
  });

  it("without keepLast: starts at 0 and every pick is a multiple of the stride", () => {
    fc.assert(
      fc.property(optionsArb, (options) => {
        const picks = thinLabels({ ...options, keepLast: false });
        const stride = strideOf(options);
        if (options.count > 0) expect(picks[0]).toBe(0);
        else expect(picks).toEqual([]);
        picks.forEach((pick) => expect(pick % stride).toBe(0));
        expect(picks).toHaveLength(Math.ceil(options.count / stride));
      }),
    );
  });

  it("with keepLast: ends at count - 1 and consecutive picks are at least one stride apart", () => {
    fc.assert(
      fc.property(optionsArb, (options) => {
        const picks = thinLabels({ ...options, keepLast: true });
        const stride = strideOf(options);
        if (options.count === 0) {
          expect(picks).toEqual([]);
          return;
        }
        expect(picks[picks.length - 1]).toBe(options.count - 1);
        picks.forEach((pick, index) => {
          const previous = picks[index - 1];
          if (previous !== undefined) expect(pick - previous).toBeGreaterThanOrEqual(stride);
        });
      }),
    );
  });

  it("never returns more than maxLabels picks", () => {
    fc.assert(
      fc.property(optionsArb, (options) => {
        if (options.maxLabels === undefined) return;
        expect(thinLabels(options).length).toBeLessThanOrEqual(options.maxLabels);
      }),
    );
  });
});
