// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { known, partial, unknown } from "./datum.js";
import { stackTotal, type StackSeries } from "./stack.js";

const series: StackSeries[] = [
  { key: "ok", label: "Succeeded" },
  { key: "bad", label: "Failed" },
];

describe("stackTotal", () => {
  it("is known when every part is known", () => {
    expect(stackTotal(series, [{ series: "ok", datum: known(3) }, { series: "bad", datum: known(1) }])).toEqual(known(4));
  });

  it("is partial when a part is unknown, never a total that counts the unknown part as 0", () => {
    const total = stackTotal(series, [{ series: "ok", datum: known(3) }, { series: "bad", datum: unknown("no outcome") }]);
    expect(total).toEqual(partial(3));
  });

  it("is unknown when no part is known", () => {
    expect(stackTotal(series, [{ series: "ok", datum: unknown("a") }, { series: "bad", datum: unknown("b") }])).toMatchObject({ kind: "unknown", reason: "a" });
  });

  it("is a known 0 for no series at all", () => {
    expect(stackTotal([], [])).toEqual(known(0));
  });

  it("throws RangeError for a part of a series the chart does not have, a repeat, a missing series, a negative or a blank series", () => {
    expect(() => stackTotal(series, [{ series: "ok", datum: known(1) }, { series: "x", datum: known(1) }])).toThrow(RangeError);
    expect(() => stackTotal(series, [{ series: "ok", datum: known(1) }, { series: "ok", datum: known(1) }])).toThrow(RangeError);
    expect(() => stackTotal(series, [{ series: "ok", datum: known(1) }])).toThrow(/bad/);
    expect(() => stackTotal(series, [{ series: "ok", datum: known(-1) }, { series: "bad", datum: known(1) }])).toThrow(RangeError);
    expect(() => stackTotal([{ key: "a", label: "A" }, { key: "a", label: "B" }], [])).toThrow(RangeError);
    expect(() => stackTotal([{ key: " ", label: "A" }], [{ series: " ", datum: known(1) }])).toThrow(RangeError);
  });
});
