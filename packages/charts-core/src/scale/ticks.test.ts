// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { niceDomain, ticks } from "./ticks.js";

describe("niceDomain", () => {
  it("returns [0, 5] unchanged", () => {
    expect(niceDomain(0, 5)).toEqual([0, 5]);
  });

  it("returns [0, 13] unchanged", () => {
    expect(niceDomain(0, 13)).toEqual([0, 13]);
  });

  it("rounds the top up to [0, 12]", () => {
    expect(niceDomain(0, 11.69)).toEqual([0, 12]);
  });

  it("rounds the top up to [0, 0.08]", () => {
    expect(niceDomain(0, 0.07)).toEqual([0, 0.08]);
  });

  it("uses 10 steps, so 2.5 widens to 2.6, not 3", () => {
    expect(niceDomain(0, 2.5)).toEqual([0, 2.6]);
  });

  it("widens [0, 164] to [0, 180]", () => {
    expect(niceDomain(0, 164)).toEqual([0, 180]);
  });

  it("widens [0, 123.4] to [0, 130]", () => {
    expect(niceDomain(0, 123.4)).toEqual([0, 130]);
  });

  it("honors a smaller count", () => {
    expect(niceDomain(0, 7, 2)).toEqual([0, 10]);
  });

  it("leaves a domain that is already on the step unchanged", () => {
    expect(niceDomain(-3, 7)).toEqual([-3, 7]);
  });

  it("rounds lo down to 0, not up to 0.5", () => {
    expect(niceDomain(0.3, 4.9)).toEqual([0, 5]);
  });

  it("reverses in, reverses out", () => {
    expect(niceDomain(5, 0)).toEqual([5, 0]);
  });

  it("returns a zero-width domain unchanged", () => {
    expect(niceDomain(3, 3)).toEqual([3, 3]);
  });

  it("returns [start, stop] when count is 0", () => {
    expect(niceDomain(0, 5, 0)).toEqual([0, 5]);
  });

  it("accepts the upper bound 1e15", () => {
    expect(niceDomain(0, 1e15)).toEqual([0, 1e15]);
  });

  it("never returns -0", () => {
    expect(Object.is(niceDomain(-0, 5)[0], 0)).toBe(true);
  });
});

describe("ticks", () => {
  it("returns six ticks for a count of 4", () => {
    expect(ticks(0, 5, 4)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("keeps the top tick below the domain top", () => {
    expect(ticks(0, 13, 4)).toEqual([0, 5, 10]);
  });

  it("works for [0, 130]", () => {
    expect(ticks(0, 130, 4)).toEqual([0, 50, 100]);
  });

  it("divides instead of multiplying so the last tick is exactly 0.3", () => {
    // 3 * 0.1 is 0.30000000000000004; 3 / 10 is 0.3.
    expect(ticks(0, 0.3, 4)).toEqual([0, 0.1, 0.2, 0.3]);
  });

  it("works for [0, 0.75]", () => {
    expect(ticks(0, 0.75, 4)).toEqual([0, 0.2, 0.4, 0.6]);
  });

  it("works for [0, 2.6]", () => {
    expect(ticks(0, 2.6, 4)).toEqual([0, 0.5, 1, 1.5, 2, 2.5]);
  });

  it("works for [0, 1]", () => {
    expect(ticks(0, 1, 4)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
  });

  it("works for [0, 10] with count 10", () => {
    expect(ticks(0, 10, 10)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("searches again with count 2 when a single step yields no ticks", () => {
    expect(ticks(0, 3, 1)).toEqual([0, 2]);
  });

  it("retries with count 2 for [1.1, 1.9]", () => {
    expect(ticks(1.1, 1.9, 1)).toEqual([1.5]);
  });

  it("works across zero", () => {
    expect(ticks(-3, 7, 4)).toEqual([-2, 0, 2, 4, 6]);
  });

  it("returns descending ticks when stop < start", () => {
    expect(ticks(5, 0, 4)).toEqual([5, 4, 3, 2, 1, 0]);
  });

  it("returns one tick for a zero-width domain", () => {
    expect(ticks(3, 3, 4)).toEqual([3]);
  });

  it("returns [] for count 0", () => {
    expect(ticks(0, 5, 0)).toEqual([]);
  });

  it("accepts the upper bound 1e15", () => {
    expect(ticks(0, 1e15, 4)).toEqual([0, 2e14, 4e14, 6e14, 8e14, 1e15]);
  });

  it("accepts the lower span bound 1e-15", () => {
    expect(ticks(0, 1e-15, 4)).toEqual([0, 2e-16, 4e-16, 6e-16, 8e-16, 1e-15]);
  });

  it("returns 101 ticks for the count bound of 100", () => {
    expect(ticks(0, 5, 100).length).toBe(101);
  });
});

describe("ticks and niceDomain bounds", () => {
  it("rejects values far outside +/-1e15", () => {
    expect(() => ticks(0, 1e20, 4)).toThrow(RangeError);
    expect(() => ticks(-1e20, 0, 4)).toThrow(RangeError);
    expect(() => niceDomain(0, 1e20)).toThrow(RangeError);
  });

  it("rejects spans far below 1e-15", () => {
    expect(() => ticks(0, 1e-20, 4)).toThrow(RangeError);
    expect(() => ticks(0, 5e-324, 4)).toThrow(RangeError);
  });

  it("checks before returning, so NaN and Infinity throw instead of yielding []", () => {
    expect(() => ticks(NaN, 5, 4)).toThrow(RangeError);
    expect(() => ticks(0, Infinity, 4)).toThrow(RangeError);
    expect(() => ticks(0, 5, NaN)).toThrow(RangeError);
  });

  it("rejects invalid counts", () => {
    expect(() => ticks(0, 5, -1)).toThrow(RangeError);
    expect(() => ticks(0, 5, 1.5)).toThrow(RangeError);
    expect(() => ticks(0, 5, 101)).toThrow(RangeError);
  });

  it("names the offending argument in the message", () => {
    expect(() => ticks(NaN, 5, 4)).toThrow(/start/);
    expect(() => ticks(0, Infinity, 4)).toThrow(/stop/);
    expect(() => ticks(0, 5, NaN)).toThrow(/count/);
  });
});

describe("worked examples against today's charts", () => {
  it("TrendColumns: values 5 and 0.5", () => {
    expect(niceDomain(0, 5)).toEqual([0, 5]);
    expect(ticks(0, 5, 4)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("TrendColumns: 14 days valued 0 to 13", () => {
    expect(niceDomain(0, 13)).toEqual([0, 13]);
    expect(ticks(0, 13, 4)).toEqual([0, 5, 10]);
  });

  it("StackedColumns: largest total 10", () => {
    expect(niceDomain(0, 10)).toEqual([0, 10]);
    expect(ticks(0, 10, 5)).toEqual([0, 2, 4, 6, 8, 10]);
  });

  it("ReplayCompareBars: niceScale(4.82) gives max 5", () => {
    expect(niceDomain(0, 4.82)).toEqual([0, 5]);
    expect(ticks(0, 5, 4)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("ReplayCompareBars: niceScale(0) with the layout's default span 1", () => {
    expect(niceDomain(0, 1)).toEqual([0, 1]);
    expect(ticks(0, 1, 4)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
  });

  it("ReplayCompareBars: niceScale(11.69) is a visible change for W26", () => {
    expect(niceDomain(0, 11.69)).toEqual([0, 12]);
    expect(ticks(0, 12, 4)).toEqual([0, 2, 4, 6, 8, 10, 12]);
  });

  it("range-bar: niceMax(164) is a visible change", () => {
    expect(niceDomain(0, 164)).toEqual([0, 180]);
    expect(ticks(0, 180, 4)).toEqual([0, 50, 100, 150]);
  });
});