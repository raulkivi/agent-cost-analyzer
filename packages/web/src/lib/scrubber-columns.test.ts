// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import { scrubberColumns, scrubberLayout } from "./scrubber-columns.js";

describe("scrubberColumns", () => {
  it("returns an empty array for empty costs", () => {
    expect(scrubberColumns([], 32)).toEqual([]);
  });

  it("scales known costs proportionally to the max cost", () => {
    expect(scrubberColumns([1, 2, 4], 32)).toEqual([
      { kind: "known", height: 8 },
      { kind: "known", height: 16 },
      { kind: "known", height: 32 },
    ]);
  });

  it("renders null costs as half-height unknown columns", () => {
    expect(scrubberColumns([null, 10], 32)).toEqual([
      { kind: "unknown", height: 16 },
      { kind: "known", height: 32 },
    ]);
    expect(scrubberColumns([null], 33)).toEqual([
      { kind: "unknown", height: 17 },
    ]);
  });

  it("floors tiny known costs at 2px and zero-cost columns at 0", () => {
    expect(scrubberColumns([0.001, 1000, 0], 32)).toEqual([
      { kind: "known", height: 2 },
      { kind: "known", height: 32 },
      { kind: "known", height: 0 },
    ]);
  });

  it("treats an all-zero set as zero-height known columns", () => {
    expect(scrubberColumns([0, 0, null], 32)).toEqual([
      { kind: "known", height: 0 },
      { kind: "known", height: 0 },
      { kind: "unknown", height: 16 },
    ]);
  });

  it("rounds scaled heights the same way as the example (1/3, 3/3)", () => {
    expect(scrubberColumns([1, 3], 32)).toEqual([
      { kind: "known", height: 11 },
      { kind: "known", height: 32 },
    ]);
  });

  it("keeps precision at the 1e12 upper bound", () => {
    expect(scrubberColumns([1e12, 5e11], 32)).toEqual([
      { kind: "known", height: 32 },
      { kind: "known", height: 16 },
    ]);
  });

  it.each([7, 201, 0, -1, 32.5, NaN, Infinity, 1e20])(
    "rejects stripHeight %s",
    (stripHeight) => {
      expect(() => scrubberColumns([], stripHeight)).toThrow(RangeError);
    },
  );

  it("accepts the stripHeight boundary values 8 and 200", () => {
    expect(scrubberColumns([1], 8)).toEqual([{ kind: "known", height: 8 }]);
    expect(scrubberColumns([1], 200)).toEqual([{ kind: "known", height: 200 }]);
  });

  it("checks stripHeight before the empty-costs case", () => {
    expect(() => scrubberColumns([], 7)).toThrow(RangeError);
  });

  it.each([[-1], [NaN], [Infinity], [-Infinity], [1e12 + 1000], [1e20]])(
    "rejects costs containing %s",
    (bad) => {
      expect(() => scrubberColumns([bad], 32)).toThrow(RangeError);
    },
  );

  it("rejects more than 100000 entries", () => {
    expect(() => scrubberColumns(new Array(100001).fill(1), 32)).toThrow(
      RangeError,
    );
  });

  it("handles exactly 100000 entries", () => {
    const columns = scrubberColumns(new Array(100000).fill(1), 32);
    expect(columns).toHaveLength(100000);
    expect(columns[0]).toEqual({ kind: "known", height: 32 });
  });

  it("does not mutate the input array", () => {
    const costs: (number | null)[] = [null, 3, 0.5];
    const snapshot = [...costs];
    scrubberColumns(costs, 32);
    expect(costs).toEqual(snapshot);
  });
});

describe("scrubberLayout", () => {
  it("returns a zero-width layout for zero turns", () => {
    expect(scrubberLayout(0, 800)).toEqual({
      columnWidth: 0,
      gap: 0,
      turnsPerColumn: 1,
    });
  });

  it("gives a single turn the whole strip", () => {
    expect(scrubberLayout(1, 800)).toEqual({
      columnWidth: 800,
      gap: 2,
      turnsPerColumn: 1,
    });
  });

  it("uses gaps while the gapped column stays at least 3px", () => {
    expect(scrubberLayout(8, 800)).toEqual({
      columnWidth: (800 - 14) / 8,
      gap: 2,
      turnsPerColumn: 1,
    });
  });

  it("falls back to gapless columns once the gapped width drops below 3px", () => {
    expect(scrubberLayout(160, 798)).toEqual({
      columnWidth: 3,
      gap: 2,
      turnsPerColumn: 1,
    });
    expect(scrubberLayout(161, 798)).toEqual({
      columnWidth: 798 / 161,
      gap: 0,
      turnsPerColumn: 1,
    });
  });

  it("uses a full-width column when the strip fits exactly one turn", () => {
    expect(scrubberLayout(800, 800)).toEqual({
      columnWidth: 1,
      gap: 0,
      turnsPerColumn: 1,
    });
  });

  it("wraps turns into extra columns when the strip cannot fit them", () => {
    expect(scrubberLayout(801, 800)).toEqual({
      columnWidth: 1,
      gap: 0,
      turnsPerColumn: 2,
    });
    expect(scrubberLayout(1601, 800)).toEqual({
      columnWidth: 1,
      gap: 0,
      turnsPerColumn: 3,
    });
  });

  it("handles the extreme 100000-turn case", () => {
    expect(scrubberLayout(100000, 1)).toEqual({
      columnWidth: 1,
      gap: 0,
      turnsPerColumn: 100000,
    });
  });

  it.each([-1, 100001, 1.5, NaN, Infinity, 1e20])(
    "rejects turnCount %s",
    (turnCount) => {
      expect(() => scrubberLayout(turnCount, 800)).toThrow(RangeError);
    },
  );

  it.each([0, -1, 10001, 2.5, NaN, Infinity, 1e20])(
    "rejects stripWidth %s",
    (stripWidth) => {
      expect(() => scrubberLayout(1, stripWidth)).toThrow(RangeError);
    },
  );

  it("checks stripWidth before the zero-turn case", () => {
    expect(() => scrubberLayout(0, 0)).toThrow(RangeError);
  });
});
