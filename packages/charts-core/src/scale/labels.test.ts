// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { thinLabels } from "./labels.js";

describe("thinLabels", () => {
  it("keeps every second label for the TrendColumns 14-day strip", () => {
    expect(thinLabels({ count: 14, step: 26, labelWidth: 36, maxLabels: 20 })).toEqual([
      0, 2, 4, 6, 8, 10, 12,
    ]);
  });

  it("keeps all four labels of a small TurnChart", () => {
    expect(thinLabels({ count: 4, step: 100, labelWidth: 40, keepLast: true })).toEqual([0, 1, 2, 3]);
  });

  it("returns nothing for count 0 even with keepLast", () => {
    expect(thinLabels({ count: 0, step: 100, labelWidth: 40, keepLast: true })).toEqual([]);
  });

  it("returns a single label for count 1 with keepLast", () => {
    expect(thinLabels({ count: 1, step: 100, labelWidth: 40, keepLast: true })).toEqual([0]);
  });

  it("drops the near-last pick for the last one on the TurnChart 60-day strip", () => {
    expect(
      thinLabels({ count: 60, step: 9, labelWidth: 40, keepLast: true }),
    ).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 59]);
  });

  it("strides by maxLabels alone when there is room for every label width", () => {
    expect(thinLabels({ count: 30, step: 88, maxLabels: 6 })).toEqual([0, 5, 10, 15, 20, 25]);
  });

  it("drops a pick closer than one stride to the last in favor of the last", () => {
    // [0, 5, 10, 11] would be the plain "multiples plus the last"; 10 is
    // only one unit before the last of 11, so 10 goes and 11 stays.
    expect(thinLabels({ count: 12, step: 1, labelWidth: 5, keepLast: true })).toEqual([0, 5, 11]);
  });

  it("does not duplicate the last when the last is itself a multiple", () => {
    expect(thinLabels({ count: 11, step: 1, labelWidth: 5, keepLast: true })).toEqual([0, 5, 10]);
  });

  it("strides past a fractional step when labels do not fit", () => {
    expect(thinLabels({ count: 10000, step: 0.01, labelWidth: 36 })).toEqual([0, 3600, 7200]);
  });

  it("keeps the very last index when labels do not fit and keepLast is set", () => {
    expect(
      thinLabels({ count: 10000, step: 0.01, labelWidth: 36, keepLast: true }),
    ).toEqual([0, 3600, 9999]);
  });

  it("throws RangeError for step not above 0 when count is above 0", () => {
    expect(() => thinLabels({ count: 3, step: 0 })).toThrow(RangeError);
    expect(() => thinLabels({ count: 3, step: -1 })).toThrow(RangeError);
  });

  it("throws RangeError for count above 10,000", () => {
    expect(() => thinLabels({ count: 10001, step: 10 })).toThrow(RangeError);
  });

  it("throws RangeError for labelWidth that is not finite", () => {
    expect(() => thinLabels({ count: 3, step: 10, labelWidth: NaN })).toThrow(RangeError);
  });

  it("throws RangeError for maxLabels below 1", () => {
    expect(() => thinLabels({ count: 3, step: 10, maxLabels: 0 })).toThrow(RangeError);
  });
});