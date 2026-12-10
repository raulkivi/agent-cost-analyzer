// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { niceDomain, ticks } from "./ticks.js";

interface ValueCase {
  readonly name: string;
  readonly actual: () => unknown;
  readonly expected: unknown;
}

interface ThrowCase {
  readonly name: string;
  readonly call: () => unknown;
  readonly argument: RegExp;
}

const hasNegativeZero = (values: readonly number[]): boolean =>
  values.some((v) => Object.is(v, -0));

const niceDomainCases: readonly ValueCase[] = [
  { name: "§6.1 niceDomain(0, 5)", actual: () => niceDomain(0, 5), expected: [0, 5] },
  { name: "§6.1 niceDomain(0, 13)", actual: () => niceDomain(0, 13), expected: [0, 13] },
  { name: "§6.1 niceDomain(0, 11.69)", actual: () => niceDomain(0, 11.69), expected: [0, 12] },
  { name: "§6.1 niceDomain(0, 0.07)", actual: () => niceDomain(0, 0.07), expected: [0, 0.08] },
  {
    name: "§6.1 niceDomain(0, 2.5): ten steps, so 2.6 not 3",
    actual: () => niceDomain(0, 2.5),
    expected: [0, 2.6],
  },
  { name: "§6.1 niceDomain(0, 164)", actual: () => niceDomain(0, 164), expected: [0, 180] },
  { name: "§6.1 niceDomain(0, 123.4)", actual: () => niceDomain(0, 123.4), expected: [0, 130] },
  { name: "§6.1 niceDomain(0, 7, 2)", actual: () => niceDomain(0, 7, 2), expected: [0, 10] },
  { name: "§6.1 niceDomain(-3, 7)", actual: () => niceDomain(-3, 7), expected: [-3, 7] },
  {
    name: "§6.1 niceDomain(0.3, 4.9): lo rounds down to 0, not up to 0.5",
    actual: () => niceDomain(0.3, 4.9),
    expected: [0, 5],
  },
  {
    name: "§6.1 niceDomain(5, 0): reversed in, reversed out",
    actual: () => niceDomain(5, 0),
    expected: [5, 0],
  },
  {
    name: "§6.1 niceDomain(11.69, 0): reversed in, reversed out, nice applied",
    actual: () => niceDomain(11.69, 0),
    expected: [12, 0],
  },
  {
    name: "§6.1 niceDomain(7, 0, 2): reversed with count",
    actual: () => niceDomain(7, 0, 2),
    expected: [10, 0],
  },
  { name: "§6.1 niceDomain(3, 3): zero width", actual: () => niceDomain(3, 3), expected: [3, 3] },
  { name: "§6.1 niceDomain(0, 5, 0): count 0", actual: () => niceDomain(0, 5, 0), expected: [0, 5] },
  {
    name: "§6.1 niceDomain(0, 5, undefined): count defaults to 10",
    actual: () => niceDomain(0, 5, undefined),
    expected: niceDomain(0, 5, 10),
  },
  {
    name: "§6.1 niceDomain(0, 1e15): the upper bound",
    actual: () => niceDomain(0, 1e15),
    expected: [0, 1e15],
  },
  {
    name: "§6.5 example 1: niceDomain(0, 5)",
    actual: () => niceDomain(0, 5),
    expected: [0, 5],
  },
  {
    name: "§6.5 example 2: niceDomain(0, 13)",
    actual: () => niceDomain(0, 13),
    expected: [0, 13],
  },
  {
    name: "§6.5 example 3: niceDomain(0, 10)",
    actual: () => niceDomain(0, 10),
    expected: [0, 10],
  },
  {
    name: "§6.5 example 4: niceDomain(0, 4.82)",
    actual: () => niceDomain(0, 4.82),
    expected: [0, 5],
  },
  {
    name: "§6.5 example 6: niceDomain(0, 11.69)",
    actual: () => niceDomain(0, 11.69),
    expected: [0, 12],
  },
  {
    name: "§6.5 example 7: niceDomain(0, 164)",
    actual: () => niceDomain(0, 164),
    expected: [0, 180],
  },
];

const tickCases: readonly ValueCase[] = [
  { name: "§6.1 ticks(0, 5, 4): six ticks for a count of 4", actual: () => ticks(0, 5, 4), expected: [0, 1, 2, 3, 4, 5] },
  { name: "§6.1 ticks(0, 13, 4): top tick below domain top", actual: () => ticks(0, 13, 4), expected: [0, 5, 10] },
  { name: "§6.1 ticks(0, 130, 4)", actual: () => ticks(0, 130, 4), expected: [0, 50, 100] },
  {
    name: "§6.1 ticks(0, 0.3, 4): last is exactly 0.3",
    actual: () => ticks(0, 0.3, 4),
    expected: [0, 0.1, 0.2, 0.3],
  },
  { name: "§6.1 ticks(0, 0.75, 4)", actual: () => ticks(0, 0.75, 4), expected: [0, 0.2, 0.4, 0.6] },
  {
    name: "§6.1 ticks(0, 2.6, 4)",
    actual: () => ticks(0, 2.6, 4),
    expected: [0, 0.5, 1, 1.5, 2, 2.5],
  },
  {
    name: "§6.1 ticks(0, 1, 4)",
    actual: () => ticks(0, 1, 4),
    expected: [0, 0.2, 0.4, 0.6, 0.8, 1],
  },
  {
    name: "§6.1 ticks(0, 10, 10)",
    actual: () => ticks(0, 10, 10),
    expected: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  },
  { name: "§6.1 ticks(0, 3, 1)", actual: () => ticks(0, 3, 1), expected: [0, 2] },
  {
    name: "§6.1 ticks(1.1, 1.9, 1): count 1 retries with count 2",
    actual: () => ticks(1.1, 1.9, 1),
    expected: [1.5],
  },
  { name: "§6.1 ticks(-3, 7, 4)", actual: () => ticks(-3, 7, 4), expected: [-2, 0, 2, 4, 6] },
  {
    name: "§6.1 ticks(5, 0, 4): descending input gives descending output",
    actual: () => ticks(5, 0, 4),
    expected: [5, 4, 3, 2, 1, 0],
  },
  {
    name: "§6.1 ticks(13, 0, 4): descending, top tick below domain top",
    actual: () => ticks(13, 0, 4),
    expected: [10, 5, 0],
  },
  {
    name: "§6.1 ticks(7, -3, 4): descending across zero",
    actual: () => ticks(7, -3, 4),
    expected: [6, 4, 2, 0, -2],
  },
  {
    name: "§6.1 ticks(0.3, 0, 4): descending, exact 0.3",
    actual: () => ticks(0.3, 0, 4),
    expected: [0.3, 0.2, 0.1, 0],
  },
  { name: "§6.1 ticks(3, 3, 4): zero-width domain", actual: () => ticks(3, 3, 4), expected: [3] },
  { name: "§6.1 ticks(0, 5, 0): count 0", actual: () => ticks(0, 5, 0), expected: [] },
  { name: "§6.1 ticks(0, 5, -0): count -0 is the integer 0", actual: () => ticks(0, 5, -0), expected: [] },
  {
    name: "§6.1 ticks(0, 1e15, 4): the upper bound",
    actual: () => ticks(0, 1e15, 4),
    expected: [0, 2e14, 4e14, 6e14, 8e14, 1e15],
  },
  {
    name: "§6.1 ticks(0, 1e-15, 4): the lower span bound",
    actual: () => ticks(0, 1e-15, 4),
    expected: [0, 2e-16, 4e-16, 6e-16, 8e-16, 1e-15],
  },
  {
    name: "§6.1 ticks(1e-15, 0, 4): the lower span bound, descending",
    actual: () => ticks(1e-15, 0, 4),
    expected: [1e-15, 8e-16, 6e-16, 4e-16, 2e-16, 0],
  },
  {
    name: "§6.1 ticks(-1e15, 1e15, 4): both position bounds",
    actual: () => ticks(-1e15, 1e15, 4),
    expected: [-1e15, -5e14, 0, 5e14, 1e15],
  },
  {
    name: "§6.5 example 1: ticks(0, 5, 4)",
    actual: () => ticks(0, 5, 4),
    expected: [0, 1, 2, 3, 4, 5],
  },
  { name: "§6.5 example 2: ticks(0, 13, 4)", actual: () => ticks(0, 13, 4), expected: [0, 5, 10] },
  {
    name: "§6.5 example 3: ticks(0, 10, 4)",
    actual: () => ticks(0, 10, 4),
    expected: [0, 2, 4, 6, 8, 10],
  },
  {
    name: "§6.5 example 4: ticks(0, 5, 4) for niceScale(4.82)",
    actual: () => ticks(0, 5, 4),
    expected: [0, 1, 2, 3, 4, 5],
  },
  {
    name: "§6.5 example 5: ticks(0, 1, 4) for niceScale(0)",
    actual: () => ticks(0, 1, 4),
    expected: [0, 0.2, 0.4, 0.6, 0.8, 1],
  },
  {
    name: "§6.5 example 6: ticks(0, 12, 4)",
    actual: () => ticks(0, 12, 4),
    expected: [0, 2, 4, 6, 8, 10, 12],
  },
  {
    name: "§6.5 example 7: ticks(0, 180, 4)",
    actual: () => ticks(0, 180, 4),
    expected: [0, 50, 100, 150],
  },
];

const throwCases: readonly ThrowCase[] = [
  { name: "ticks(0, 1e20, 4): stop far above bound", call: () => ticks(0, 1e20, 4), argument: /stop/ },
  { name: "ticks(-1e20, 0, 4): start far below bound", call: () => ticks(-1e20, 0, 4), argument: /start/ },
  { name: "ticks(1e20, 0, 4): start far above bound", call: () => ticks(1e20, 0, 4), argument: /start/ },
  { name: "ticks(0, -1e20, 4): stop far below bound", call: () => ticks(0, -1e20, 4), argument: /stop/ },
  {
    name: "ticks(0, 1e15 + 0.25, 4): stop one step above bound",
    call: () => ticks(0, 1e15 + 0.25, 4),
    argument: /stop/,
  },
  {
    name: "ticks(-1e15 - 0.25, 0, 4): start one step below bound",
    call: () => ticks(-1e15 - 0.25, 0, 4),
    argument: /start/,
  },
  { name: "ticks(NaN, 5, 4): start NaN", call: () => ticks(Number.NaN, 5, 4), argument: /start/ },
  {
    name: "ticks(Infinity, 5, 4): start Infinity",
    call: () => ticks(Number.POSITIVE_INFINITY, 5, 4),
    argument: /start/,
  },
  {
    name: "ticks(-Infinity, 5, 4): start -Infinity",
    call: () => ticks(Number.NEGATIVE_INFINITY, 5, 4),
    argument: /start/,
  },
  { name: "ticks(0, NaN, 4): stop NaN", call: () => ticks(0, Number.NaN, 4), argument: /stop/ },
  {
    name: "ticks(0, Infinity, 4): stop Infinity",
    call: () => ticks(0, Number.POSITIVE_INFINITY, 4),
    argument: /stop/,
  },
  {
    name: "ticks(0, -Infinity, 4): stop -Infinity",
    call: () => ticks(0, Number.NEGATIVE_INFINITY, 4),
    argument: /stop/,
  },
  {
    name: "ticks(NaN, NaN, 4): start is checked before stop",
    call: () => ticks(Number.NaN, Number.NaN, 4),
    argument: /start/,
  },
  {
    name: "ticks(NaN, 5, NaN): start is checked before count",
    call: () => ticks(Number.NaN, 5, Number.NaN),
    argument: /start/,
  },
  {
    name: "ticks(0, NaN, 1.5): stop is checked before count",
    call: () => ticks(0, Number.NaN, 1.5),
    argument: /stop/,
  },
  { name: "ticks(0, 1e-20, 4): span far below 1e-15", call: () => ticks(0, 1e-20, 4), argument: /./ },
  { name: "ticks(0, 5e-324, 4): span far below 1e-15", call: () => ticks(0, 5e-324, 4), argument: /./ },
  { name: "ticks(0, 9e-16, 4): span one step below 1e-15", call: () => ticks(0, 9e-16, 4), argument: /./ },
  { name: "ticks(0, -1e-20, 4): negative tiny span", call: () => ticks(0, -1e-20, 4), argument: /./ },
  { name: "ticks(1e-20, 0, 4): descending tiny span", call: () => ticks(1e-20, 0, 4), argument: /./ },
  { name: "ticks(0, 5, NaN): count NaN", call: () => ticks(0, 5, Number.NaN), argument: /count/ },
  { name: "ticks(0, 5, -1): count below 0", call: () => ticks(0, 5, -1), argument: /count/ },
  { name: "ticks(0, 5, 1.5): count not an integer", call: () => ticks(0, 5, 1.5), argument: /count/ },
  { name: "ticks(0, 5, 0.5): count not an integer", call: () => ticks(0, 5, 0.5), argument: /count/ },
  { name: "ticks(0, 5, 100.5): count not an integer", call: () => ticks(0, 5, 100.5), argument: /count/ },
  { name: "ticks(0, 5, 101): count one above bound", call: () => ticks(0, 5, 101), argument: /count/ },
  { name: "ticks(0, 5, 1e20): count far above bound", call: () => ticks(0, 5, 1e20), argument: /count/ },
  { name: "ticks(0, 5, -1e20): count far below bound", call: () => ticks(0, 5, -1e20), argument: /count/ },
  {
    name: "ticks(0, 5, Infinity): count Infinity",
    call: () => ticks(0, 5, Number.POSITIVE_INFINITY),
    argument: /count/,
  },
  {
    name: "ticks(0, 5, -Infinity): count -Infinity",
    call: () => ticks(0, 5, Number.NEGATIVE_INFINITY),
    argument: /count/,
  },
  {
    name: "ticks(3, 3, 1.5): zero-width domain still checks count",
    call: () => ticks(3, 3, 1.5),
    argument: /count/,
  },
  {
    name: "ticks(NaN, 5, 0): count 0 does not skip the checks",
    call: () => ticks(Number.NaN, 5, 0),
    argument: /start/,
  },
  { name: "niceDomain(0, 1e20): stop far above bound", call: () => niceDomain(0, 1e20), argument: /stop/ },
  { name: "niceDomain(-1e20, 0): start far below bound", call: () => niceDomain(-1e20, 0), argument: /start/ },
  {
    name: "niceDomain(0, 1e15 + 0.25): stop one step above bound",
    call: () => niceDomain(0, 1e15 + 0.25),
    argument: /stop/,
  },
  { name: "niceDomain(NaN, 5): start NaN", call: () => niceDomain(Number.NaN, 5), argument: /start/ },
  {
    name: "niceDomain(0, Infinity): stop Infinity",
    call: () => niceDomain(0, Number.POSITIVE_INFINITY),
    argument: /stop/,
  },
  { name: "niceDomain(0, 1e-20): span far below 1e-15", call: () => niceDomain(0, 1e-20), argument: /./ },
  { name: "niceDomain(0, 5, NaN): count NaN", call: () => niceDomain(0, 5, Number.NaN), argument: /count/ },
  { name: "niceDomain(0, 5, -1): count below 0", call: () => niceDomain(0, 5, -1), argument: /count/ },
  { name: "niceDomain(0, 5, 1.5): count not an integer", call: () => niceDomain(0, 5, 1.5), argument: /count/ },
  { name: "niceDomain(0, 5, 101): count above bound", call: () => niceDomain(0, 5, 101), argument: /count/ },
  { name: "niceDomain(0, 5, 1e20): count far above bound", call: () => niceDomain(0, 5, 1e20), argument: /count/ },
  {
    name: "niceDomain(NaN, 5, 0): count 0 does not skip the checks",
    call: () => niceDomain(Number.NaN, 5, 0),
    argument: /start/,
  },
  {
    name: "niceDomain(3, 3, 1.5): zero-width domain still checks count",
    call: () => niceDomain(3, 3, 1.5),
    argument: /count/,
  },
];

const domainArbitrary = fc
  .tuple(
    fc.double({ min: -1000, max: 1000, noNaN: true }),
    fc.double({ min: 0.01, max: 1000, noNaN: true }),
  )
  .map(([start, width]) => ({ start, stop: start + width }));

describe("§6.1 niceDomain: required cases and worked examples", () => {
  it.each(niceDomainCases)("$name", ({ actual, expected }) => {
    expect(actual()).toEqual(expected);
  });
});

describe("§6.1 ticks: required cases and worked examples", () => {
  it.each(tickCases)("$name", ({ actual, expected }) => {
    expect(actual()).toEqual(expected);
  });

  it("§6.1 ticks(0, 0.3, 4): the last tick is exactly 0.3", () => {
    expect(ticks(0, 0.3, 4).at(-1)).toBe(0.3);
  });

  it("§6.1 ticks(0, 5, 100): the count bound gives 101 ticks", () => {
    expect(ticks(0, 5, 100).length).toBe(101);
  });

  it("§6.1 ticks(0, 5, 100): ticks are k / 20, never multiplied by a fractional step", () => {
    const result = ticks(0, 5, 100);
    expect(result.at(0)).toBe(0);
    expect(result.at(6)).toBe(6 / 20);
    expect(result.at(-1)).toBe(5);
  });
});

describe("§6.1 argument checks (general rules 1 and 2)", () => {
  it.each(throwCases)("§6.1 RangeError: $name", ({ call, argument }) => {
    expect(call).toThrow(RangeError);
    expect(call).toThrow(argument);
  });

  it("§6.1 span check comes before the count check: message does not name count", () => {
    expect(() => ticks(0, 1e-20, 1.5)).toThrow(RangeError);
    expect(() => ticks(0, 1e-20, 1.5)).not.toThrow(/count/);
  });

  it("§6.1 valid bounds do not throw: span 0, 1e-15, count 0 and 100", () => {
    expect(() => ticks(3, 3, 0)).not.toThrow();
    expect(() => ticks(0, 1e-15, 100)).not.toThrow();
    expect(() => ticks(-1e15, 1e15, 100)).not.toThrow();
    expect(() => niceDomain(-1e15, 1e15, 100)).not.toThrow();
    expect(() => niceDomain(0, 1e-15, 0)).not.toThrow();
  });
});

describe("general rule 4: never return -0", () => {
  it("§6.1 niceDomain(-0, 5): first element is 0, not -0", () => {
    const result = niceDomain(-0, 5);
    expect(Object.is(result[0], 0)).toBe(true);
    expect(result[1]).toBe(5);
  });

  it("§6.1 niceDomain(-5, -0.3): the rounded-up end is 0, not -0", () => {
    const result = niceDomain(-5, -0.3);
    expect(result[0]).toBe(-5);
    expect(Object.is(result[1], 0)).toBe(true);
  });

  it("§6.1 niceDomain(-0.3, -5): the rounded-up end is 0, not -0, reversed", () => {
    const result = niceDomain(-0.3, -5);
    expect(Object.is(result[0], 0)).toBe(true);
    expect(result[1]).toBe(-5);
  });

  it("§6.1 ticks(-0.2, 5, 4): the first tick (integer step branch) is 0, not -0", () => {
    const result = ticks(-0.2, 5, 4);
    expect(result).toEqual([0, 1, 2, 3, 4, 5]);
    expect(hasNegativeZero(result)).toBe(false);
  });

  it("§6.1 ticks(-0.02, 0.5, 4): the first tick (fractional step branch) is 0, not -0", () => {
    const result = ticks(-0.02, 0.5, 4);
    expect(result).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5]);
    expect(hasNegativeZero(result)).toBe(false);
  });

  it("§6.1 ticks(5, -0.2, 4): the last tick of a descending list is 0, not -0", () => {
    const result = ticks(5, -0.2, 4);
    expect(result).toEqual([5, 4, 3, 2, 1, 0]);
    expect(hasNegativeZero(result)).toBe(false);
  });

  it("§6.1 ticks(-3, 7, 4): the tick at zero is 0, not -0", () => {
    expect(hasNegativeZero(ticks(-3, 7, 4))).toBe(false);
  });

  it("§6.1 ticks(-0, 5, 4): start of -0 yields 0", () => {
    const result = ticks(-0, 5, 4);
    expect(result).toEqual([0, 1, 2, 3, 4, 5]);
    expect(hasNegativeZero(result)).toBe(false);
  });
});

describe("§6.1 properties within the documented bounds", () => {
  it("§6.1 ticks: finite, strictly ascending, within the domain", () => {
    fc.assert(
      fc.property(domainArbitrary, fc.integer({ min: 1, max: 100 }), ({ start, stop }, count) => {
        const result = ticks(start, stop, count);
        for (const [index, value] of result.entries()) {
          expect(Number.isFinite(value)).toBe(true);
          expect(value).toBeGreaterThanOrEqual(start);
          expect(value).toBeLessThanOrEqual(stop);
          expect(Object.is(value, -0)).toBe(false);
          const previous = result[index - 1];
          if (previous !== undefined) {
            expect(value).toBeGreaterThan(previous);
          }
        }
      }),
    );
  });

  it("§6.1 ticks: descending input is the reverse of the ascending result", () => {
    fc.assert(
      fc.property(domainArbitrary, fc.integer({ min: 0, max: 100 }), ({ start, stop }, count) => {
        expect(ticks(stop, start, count)).toEqual([...ticks(start, stop, count)].reverse());
      }),
    );
  });

  it("§6.1 ticks: count 0 returns [] for any valid domain", () => {
    fc.assert(
      fc.property(domainArbitrary, ({ start, stop }) => {
        expect(ticks(start, stop, 0)).toEqual([]);
      }),
    );
  });

  it("§6.1 ticks: a zero-width domain returns [start] for any valid count", () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1000, max: 1000, noNaN: true }).filter((v) => !Object.is(v, -0)),
        fc.integer({ min: 1, max: 100 }),
        (value, count) => {
          expect(ticks(value, value, count)).toEqual([value]);
        },
      ),
    );
  });

  it("§6.1 niceDomain: contains the input domain (tolerance for float rounding)", () => {
    fc.assert(
      fc.property(domainArbitrary, fc.integer({ min: 1, max: 100 }), ({ start, stop }, count) => {
        const [lo, hi] = niceDomain(start, stop, count);
        expect(Number.isFinite(lo)).toBe(true);
        expect(Number.isFinite(hi)).toBe(true);
        expect(lo).toBeLessThanOrEqual(start + 1e-9 * Math.max(1, Math.abs(start)));
        expect(hi).toBeGreaterThanOrEqual(stop - 1e-9 * Math.max(1, Math.abs(stop)));
        expect(Object.is(lo, -0)).toBe(false);
        expect(Object.is(hi, -0)).toBe(false);
      }),
    );
  });

  it("§6.1 niceDomain: contains an integer input domain exactly", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1_000_000, max: 1_000_000 }),
        fc.integer({ min: 1, max: 1_000_000 }),
        fc.integer({ min: 1, max: 100 }),
        (start, width, count) => {
          const stop = start + width;
          const [lo, hi] = niceDomain(start, stop, count);
          expect(lo).toBeLessThanOrEqual(start);
          expect(hi).toBeGreaterThanOrEqual(stop);
        },
      ),
    );
  });

  it("§6.1 niceDomain: reversed input gives the reversed result", () => {
    fc.assert(
      fc.property(domainArbitrary, fc.integer({ min: 0, max: 100 }), ({ start, stop }, count) => {
        const forward = niceDomain(start, stop, count);
        expect(niceDomain(stop, start, count)).toEqual([forward[1], forward[0]]);
      }),
    );
  });

  it("§6.1 niceDomain: count 0 and zero width return the input unchanged", () => {
    fc.assert(
      fc.property(domainArbitrary, ({ start, stop }) => {
        // General rule 4 outranks "unchanged": a -0 end comes back as 0, and x + 0 turns -0 into 0.
        expect(niceDomain(start, stop, 0)).toEqual([start + 0, stop + 0]);
      }),
    );
  });
});
