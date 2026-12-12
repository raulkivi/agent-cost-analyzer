// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { scrubberColumns, scrubberLayout } from "./scrubber-columns.js";

describe("scrubberColumns (acceptance)", () => {
  it("returns an empty list for no turns", () => {
    expect(scrubberColumns([], 32)).toEqual([]);
  });
  it("scales known costs to the strip, the highest filling it", () => {
    expect(scrubberColumns([1, 2, 4], 32)).toEqual([
      { kind: "known", height: 8 },
      { kind: "known", height: 16 },
      { kind: "known", height: 32 },
    ]);
  });
  it("draws an unknown turn at half height, never zero", () => {
    expect(scrubberColumns([null, 10], 32)).toEqual([
      { kind: "unknown", height: 16 },
      { kind: "known", height: 32 },
    ]);
    expect(scrubberColumns([null], 33)).toEqual([
      { kind: "unknown", height: 17 },
    ]);
    expect(scrubberColumns([null, null], 8)).toEqual([
      { kind: "unknown", height: 4 },
      { kind: "unknown", height: 4 },
    ]);
  });
  it("gives a positive cost at least 2px and a zero cost 0px", () => {
    expect(scrubberColumns([0.001, 1000, 0], 32)).toEqual([
      { kind: "known", height: 2 },
      { kind: "known", height: 32 },
      { kind: "known", height: 0 },
    ]);
  });
  it("gives every known turn 0px when all known costs are zero", () => {
    expect(scrubberColumns([0, 0, null], 32)).toEqual([
      { kind: "known", height: 0 },
      { kind: "known", height: 0 },
      { kind: "unknown", height: 16 },
    ]);
  });
  it("rounds to whole pixels", () => {
    expect(scrubberColumns([1, 3], 32).map((c) => c.height)).toEqual([11, 32]);
    expect(scrubberColumns([5, 6], 200).map((c) => c.height)).toEqual([
      167, 200,
    ]);
  });
  it("handles the largest allowed cost without overflow", () => {
    expect(scrubberColumns([1e12, 5e11], 32).map((c) => c.height)).toEqual([
      32, 16,
    ]);
  });
  it.each([7, 201, 0, -1, 32.5, Number.NaN, Number.POSITIVE_INFINITY, 1e20])(
    "rejects strip height %s",
    (height) => {
      expect(() => scrubberColumns([1], height)).toThrow(RangeError);
    },
  );
  it.each([8, 200])("accepts strip height %s", (height) => {
    expect(scrubberColumns([1], height)).toEqual([{ kind: "known", height }]);
  });
  it.each([
    -1,
    -0.0001,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    1e12 + 1e3,
    1e20,
  ])("rejects cost %s", (cost) => {
    expect(() => scrubberColumns([1, cost], 32)).toThrow(RangeError);
  });
  it("rejects a bad strip height even with no turns, and before looking at costs", () => {
    expect(() => scrubberColumns([], 7)).toThrow(RangeError);
    expect(() => scrubberColumns([Number.NaN], 7)).toThrow(RangeError);
  });
  it("rejects more than 100000 turns and accepts exactly 100000", () => {
    expect(() =>
      scrubberColumns(new Array<number>(100001).fill(1), 32),
    ).toThrow(RangeError);
    expect(scrubberColumns(new Array<number>(100000).fill(1), 32)).toHaveLength(
      100000,
    );
  });
  it("does not change its input", () => {
    const costs = [3, null, 1];
    scrubberColumns(costs, 32);
    expect(costs).toEqual([3, null, 1]);
  });
});

describe("scrubberLayout (acceptance)", () => {
  it("is empty for no turns", () => {
    expect(scrubberLayout(0, 800)).toEqual({
      columnWidth: 0,
      gap: 0,
      turnsPerColumn: 1,
    });
  });
  it("gives one turn the whole strip", () => {
    expect(scrubberLayout(1, 800)).toEqual({
      columnWidth: 800,
      gap: 2,
      turnsPerColumn: 1,
    });
  });
  it("keeps the 2px gap while columns are at least 3px", () => {
    expect(scrubberLayout(8, 800)).toEqual({
      columnWidth: (800 - 14) / 8,
      gap: 2,
      turnsPerColumn: 1,
    });
    expect(scrubberLayout(160, 798)).toEqual({
      columnWidth: 3,
      gap: 2,
      turnsPerColumn: 1,
    });
  });
  it("drops the gap when gapped columns would be under 3px", () => {
    expect(scrubberLayout(161, 798)).toEqual({
      columnWidth: 798 / 161,
      gap: 0,
      turnsPerColumn: 1,
    });
    expect(scrubberLayout(800, 800)).toEqual({
      columnWidth: 1,
      gap: 0,
      turnsPerColumn: 1,
    });
  });
  it("shares 1px columns among turns below 1px per turn", () => {
    expect(scrubberLayout(801, 800)).toEqual({
      columnWidth: 1,
      gap: 0,
      turnsPerColumn: 2,
    });
    expect(scrubberLayout(1600, 800)).toEqual({
      columnWidth: 1,
      gap: 0,
      turnsPerColumn: 2,
    });
    expect(scrubberLayout(1601, 800)).toEqual({
      columnWidth: 1,
      gap: 0,
      turnsPerColumn: 3,
    });
    expect(scrubberLayout(100000, 1)).toEqual({
      columnWidth: 1,
      gap: 0,
      turnsPerColumn: 100000,
    });
  });
  it.each([-1, 100001, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 1e20])(
    "rejects turn count %s",
    (count) => {
      expect(() => scrubberLayout(count, 800)).toThrow(RangeError);
    },
  );
  it.each([0, -1, 10001, 2.5, Number.NaN, Number.POSITIVE_INFINITY, 1e20])(
    "rejects strip width %s",
    (width) => {
      expect(() => scrubberLayout(5, width)).toThrow(RangeError);
    },
  );
  it("accepts the bounds", () => {
    expect(scrubberLayout(100000, 10000).turnsPerColumn).toBe(10);
    expect(scrubberLayout(1, 1)).toEqual({
      columnWidth: 1,
      gap: 0,
      turnsPerColumn: 1,
    });
  });
  it("rejects a bad width even with no turns", () => {
    expect(() => scrubberLayout(0, 0)).toThrow(RangeError);
  });
});
