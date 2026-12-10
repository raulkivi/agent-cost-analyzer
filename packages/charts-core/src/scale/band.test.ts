// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { bandLayout } from "./band.js";

describe("bandLayout", () => {
  it("lays out the TrendColumns geometry: step 426, bar capped at maxBar 24", () => {
    const layout = bandLayout({ count: 2, width: 852, barInset: 6, maxBar: 24 });
    expect(layout.step).toBe(426);
    expect(layout.contentWidth).toBe(852);
    expect(layout.barWidth).toBe(24);
    expect(layout.bands).toEqual([
      { x: 0, width: 426 },
      { x: 426, width: 426 },
    ]);
    // (426 - 24) / 2 centers the bar in the second band.
    expect(layout.bars[1]?.x).toBe(627);
  });

  it("lays out the chat DailyChart geometry: 7 bands of 76 px, bars 48 wide", () => {
    const layout = bandLayout({ count: 7, width: 532, barFraction: 0.7, minBar: 1, maxBar: 48 });
    expect(layout.step).toBe(76);
    expect(layout.barWidth).toBe(48);
    expect(layout.bars[0]?.x).toBe(14);
  });

  it("lays out the chat TurnChart geometry: fractional step, bars at step × barFraction", () => {
    const layout = bandLayout({ count: 60, width: 536, barFraction: 0.7, minBar: 0.5, maxBar: 14 });
    expect(layout.step).toBe(536 / 60);
    expect(layout.barWidth).toBe(536 / 60 * 0.7);
  });

  it("grows the content past the width when minStep binds", () => {
    const layout = bandLayout({ count: 30, width: 200, minStep: 14 });
    expect(layout.step).toBe(14);
    expect(layout.contentWidth).toBe(420);
  });

  it("caps the bar at the step when minBar would make it wider", () => {
    const layout = bandLayout({ count: 10, width: 10, minBar: 4 });
    expect(layout.barWidth).toBe(1);
  });

  it("returns all zeros and empty arrays for count 0", () => {
    const layout = bandLayout({ count: 0, width: 100 });
    expect(layout.step).toBe(0);
    expect(layout.contentWidth).toBe(0);
    expect(layout.barWidth).toBe(0);
    expect(layout.bands).toEqual([]);
    expect(layout.bars).toEqual([]);
  });

  it("never returns -0 for a bar width clamped down to zero", () => {
    const layout = bandLayout({ count: 5, width: 5, barFraction: 0.5, barInset: 2.5 });
    expect(Object.is(layout.barWidth, -0)).toBe(false);
    expect(layout.barWidth).toBe(0);
  });

  it("throws RangeError for count outside 0 to 10,000 or non-integer", () => {
    expect(() => bandLayout({ count: 10001, width: 100 })).toThrow(RangeError);
    expect(() => bandLayout({ count: 1.5, width: 100 })).toThrow(RangeError);
    expect(() => bandLayout({ count: -1, width: 100 })).toThrow(RangeError);
  });

  it("throws RangeError for width not finite and positive, at most 1e6", () => {
    expect(() => bandLayout({ count: 2, width: 0 })).toThrow(RangeError);
    expect(() => bandLayout({ count: 2, width: -1 })).toThrow(RangeError);
    expect(() => bandLayout({ count: 2, width: NaN })).toThrow(RangeError);
    expect(() => bandLayout({ count: 2, width: 1e20 })).toThrow(RangeError);
  });

  it("throws RangeError when maxBar is below minBar", () => {
    expect(() => bandLayout({ count: 2, width: 100, minBar: 3, maxBar: 2 })).toThrow(RangeError);
  });
});