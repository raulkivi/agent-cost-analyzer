// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { drawnValue, fromCoverage, fromNullable, isIdle, known, maxOf, partial, sumOf, unknown } from "./datum.js";

describe("known", () => {
  it("holds a value with no flags by default", () => {
    expect(known(4.1)).toEqual({ kind: "known", value: 4.1, estimated: false, simulated: false });
  });

  it("keeps a complete coverage and the flags", () => {
    expect(known(2, { coverage: { known: 3, total: 3 }, estimated: true, simulated: true })).toEqual({
      kind: "known",
      value: 2,
      coverage: { known: 3, total: 3 },
      estimated: true,
      simulated: true,
    });
  });

  it("allows a negative value, which a waterfall effect needs", () => {
    expect(known(-9.8).value).toBe(-9.8);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1e20, -1e20, 1e15 + 1e5])("rejects %s", (value) => {
    expect(() => known(value)).toThrow(RangeError);
  });

  it("accepts the bounds themselves", () => {
    expect(known(1e15).value).toBe(1e15);
    expect(known(-1e15).value).toBe(-1e15);
    expect(known(1e-20).value).toBe(1e-20);
  });

  it("rejects a coverage that is not complete: that is a partial figure", () => {
    expect(() => known(2, { coverage: { known: 2, total: 3 } })).toThrow(RangeError);
  });
});

describe("partial", () => {
  it("is a lower bound with the share of turns it covers", () => {
    expect(partial(4.1, { coverage: { known: 21, total: 23 } })).toEqual({
      kind: "partial",
      value: 4.1,
      coverage: { known: 21, total: 23 },
      estimated: false,
      simulated: false,
    });
  });

  it("may omit the coverage when the source does not count turns", () => {
    expect(partial(3)).toEqual({ kind: "partial", value: 3, estimated: false, simulated: false });
  });

  it.each([
    [{ known: 0, total: 3 }],
    [{ known: 3, total: 3 }],
    [{ known: 4, total: 3 }],
    [{ known: 1.5, total: 3 }],
    [{ known: -1, total: 3 }],
    [{ known: 1, total: 1e10 }],
  ])("rejects the coverage %o", (coverage) => {
    expect(() => partial(1, { coverage })).toThrow(RangeError);
  });

  it("rejects a negative lower bound", () => {
    expect(() => partial(-1)).toThrow(RangeError);
  });
});

describe("unknown", () => {
  it("carries its reason and never a value", () => {
    const datum = unknown("No AI Credits recorded", { coverage: { known: 0, total: 3 } });
    expect(datum).toEqual({ kind: "unknown", reason: "No AI Credits recorded", coverage: { known: 0, total: 3 }, simulated: false });
    expect("value" in datum).toBe(false);
  });

  it.each(["", "   "])("rejects the empty reason %j", (reason) => {
    expect(() => unknown(reason)).toThrow(RangeError);
  });

  it("rejects a coverage with known turns or with no turns at all", () => {
    expect(() => unknown("x", { coverage: { known: 1, total: 3 } })).toThrow(RangeError);
    // No turns is an idle period, which is a known 0.
    expect(() => unknown("x", { coverage: { known: 0, total: 0 } })).toThrow(RangeError);
  });
});

describe("fromCoverage (a domain MeasureTotal: value, knownTurns, turns)", () => {
  const reason = "No figure for these turns";

  it("reads a period with no turns as a known 0, an idle period", () => {
    const datum = fromCoverage({ value: null, known: 0, total: 0, reason });
    expect(datum).toEqual({ kind: "known", value: 0, coverage: { known: 0, total: 0 }, estimated: false, simulated: false });
    expect(isIdle(datum)).toBe(true);
  });

  it("reads turns with no known figure as unknown, never 0", () => {
    expect(fromCoverage({ value: null, known: 0, total: 4, reason })).toEqual({ kind: "unknown", reason, coverage: { known: 0, total: 4 }, simulated: false });
  });

  it("reads some known turns as a partial figure", () => {
    expect(fromCoverage({ value: 4.1, known: 21, total: 23, reason, estimated: true }).kind).toBe("partial");
  });

  it("reads every known turn as a known figure", () => {
    const datum = fromCoverage({ value: 4.1, known: 23, total: 23, reason });
    expect(datum.kind).toBe("known");
    expect(isIdle(datum)).toBe(false);
  });

  it("rejects a value that contradicts the coverage", () => {
    expect(() => fromCoverage({ value: 3, known: 0, total: 0, reason })).toThrow(RangeError);
    expect(() => fromCoverage({ value: 3, known: 0, total: 2, reason })).toThrow(RangeError);
    expect(() => fromCoverage({ value: null, known: 1, total: 2, reason })).toThrow(RangeError);
  });
});

describe("fromNullable", () => {
  it("reads null as unknown with the reason, and a number as known", () => {
    expect(fromNullable(null, "not replayed")).toEqual({ kind: "unknown", reason: "not replayed", simulated: false });
    expect(fromNullable(0, "not replayed")).toEqual(known(0));
  });
});

describe("drawnValue", () => {
  it("is the figure to draw: the value, or the known part of a partial one, never a 0 for unknown", () => {
    expect(drawnValue(known(2))).toBe(2);
    expect(drawnValue(partial(1.5))).toBe(1.5);
    expect(drawnValue(unknown("x"))).toBeNull();
  });
});

describe("maxOf", () => {
  it("takes the largest drawn figure and skips unknown ones", () => {
    expect(maxOf([known(2), unknown("x"), partial(5), known(3)])).toBe(5);
  });

  it("is null, not 0, when nothing is known", () => {
    expect(maxOf([unknown("x"), unknown("y")])).toBeNull();
    expect(maxOf([])).toBeNull();
  });
});

describe("sumOf", () => {
  it("adds known figures and their coverage", () => {
    const total = sumOf([known(1, { coverage: { known: 2, total: 2 } }), known(2.5, { coverage: { known: 1, total: 1 } })]);
    expect(total).toEqual({ kind: "known", value: 3.5, coverage: { known: 3, total: 3 }, estimated: false, simulated: false });
  });

  it("is a known 0 over nothing", () => {
    expect(sumOf([])).toEqual(known(0));
  });

  it("is a partial lower bound when any part is unknown or partial", () => {
    const total = sumOf([
      known(1, { coverage: { known: 2, total: 2 } }),
      unknown("x", { coverage: { known: 0, total: 3 } }),
      partial(2, { coverage: { known: 1, total: 4 }, estimated: true }),
    ]);
    expect(total).toEqual({ kind: "partial", value: 3, coverage: { known: 3, total: 9 }, estimated: true, simulated: false });
  });

  it("drops the coverage when a part has none, rather than guess it", () => {
    expect(sumOf([known(1, { coverage: { known: 2, total: 2 } }), partial(2)])).toEqual(partial(3));
  });

  it("is unknown, with the first reason, when every part is unknown", () => {
    expect(sumOf([unknown("first"), unknown("second")])).toEqual(unknown("first"));
  });

  it("is unknown, not 0, over idle and unknown parts: nothing in it is known", () => {
    const idle = known(0, { coverage: { known: 0, total: 0 } });
    expect(sumOf([idle, unknown("x", { coverage: { known: 0, total: 3 } })])).toEqual(unknown("x", { coverage: { known: 0, total: 3 } }));
  });

  it("carries the simulated flag of any part", () => {
    expect(sumOf([known(1), known(2, { simulated: true })]).simulated).toBe(true);
  });
});
