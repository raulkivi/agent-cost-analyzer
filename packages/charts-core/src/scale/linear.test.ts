// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { linearScale } from "./linear.js";

describe("linearScale", () => {
  it("maps a value with a reversed range (a y axis)", () => {
    expect(linearScale([0, 5], [100, 0]).map(2.5)).toBe(50);
  });

  it("does not clamp above the domain", () => {
    expect(linearScale([0, 5], [100, 0]).map(10)).toBe(-100);
  });

  it("does not clamp below the domain", () => {
    expect(linearScale([0, 5], [100, 0]).map(-1)).toBe(120);
  });

  it("maps every value to the range middle for a zero-width domain", () => {
    expect(linearScale([3, 3], [100, 0]).map(7)).toBe(50);
  });

  it("accepts a zero-width range", () => {
    expect(linearScale([0, 5], [40, 40]).map(2)).toBe(40);
  });

  it("never returns -0", () => {
    expect(Object.is(linearScale([0, 5], [0, -100]).map(0), 0)).toBe(true);
  });

  it("rejects domain values beyond +/-1e15", () => {
    expect(() => linearScale([0, 1e20], [0, 1])).toThrow(RangeError);
  });

  it("rejects range values beyond +/-1e6", () => {
    expect(() => linearScale([0, 1], [0, 1e7])).toThrow(RangeError);
  });

  it("rejects a non-finite value in map", () => {
    const scale = linearScale([0, 5], [0, 1]);
    expect(() => scale.map(NaN)).toThrow(RangeError);
  });

  it("rejects a value beyond +/-1e15 in map", () => {
    const scale = linearScale([0, 5], [0, 1]);
    expect(() => scale.map(1e20)).toThrow(RangeError);
  });

  it("copies domain and range instead of aliasing the caller's arrays", () => {
    const domain = [0, 5] as [number, number];
    const range = [0, 100] as [number, number];
    const scale = linearScale(domain, range);
    domain[1] = 99;
    range[1] = -99;
    expect(scale.domain).toEqual([0, 5]);
    expect(scale.range).toEqual([0, 100]);
  });
});