// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { linearScale } from "./linear.js";

interface MapCase {
  readonly name: string;
  readonly domain: readonly [number, number];
  readonly range: readonly [number, number];
  readonly value: number;
  readonly expected: number;
}

interface ThrowCase {
  readonly name: string;
  readonly call: () => unknown;
  readonly argument: RegExp;
}

const mapCases: readonly MapCase[] = [
  { name: "§6.2 [0,5]->[100,0] map(2.5) is 50", domain: [0, 5], range: [100, 0], value: 2.5, expected: 50 },
  { name: "§6.2 [0,5]->[100,0] map(10) is -100 (no clamping)", domain: [0, 5], range: [100, 0], value: 10, expected: -100 },
  { name: "§6.2 [0,5]->[100,0] map(-1) is 120 (no clamping)", domain: [0, 5], range: [100, 0], value: -1, expected: 120 },
  { name: "§6.2 [0,5]->[100,0] map(0) is the range start", domain: [0, 5], range: [100, 0], value: 0, expected: 100 },
  { name: "§6.2 [0,5]->[100,0] map(5) is the range end", domain: [0, 5], range: [100, 0], value: 5, expected: 0 },
  { name: "§6.2 [3,3]->[100,0] map(7) is the range midpoint 50", domain: [3, 3], range: [100, 0], value: 7, expected: 50 },
  { name: "§6.2 [3,3]->[100,0] map(3) is the range midpoint 50", domain: [3, 3], range: [100, 0], value: 3, expected: 50 },
  { name: "§6.2 [3,3]->[0,1] map(-1e15) is 0.5", domain: [3, 3], range: [0, 1], value: -1e15, expected: 0.5 },
  { name: "§6.2 [3,3]->[0,1] map(1e15) is 0.5", domain: [3, 3], range: [0, 1], value: 1e15, expected: 0.5 },
  { name: "§6.2 [3,3]->[-10,10] map(1) is 0", domain: [3, 3], range: [-10, 10], value: 1, expected: 0 },
  { name: "§6.2 [0,5]->[40,40] map(2) is 40 (zero-width range)", domain: [0, 5], range: [40, 40], value: 2, expected: 40 },
  { name: "§6.2 [0,5]->[40,40] map(100) is 40 (zero-width range)", domain: [0, 5], range: [40, 40], value: 100, expected: 40 },
  { name: "§6.2 [0,10]->[0,100] map(5) is 50 (ascending range)", domain: [0, 10], range: [0, 100], value: 5, expected: 50 },
  { name: "§6.2 [0,10]->[20,30] map(20) is 40 (above the domain)", domain: [0, 10], range: [20, 30], value: 20, expected: 40 },
  { name: "§6.2 [-1e15,1e15]->[0,1] map(0) is 0.5 (domain bounds)", domain: [-1e15, 1e15], range: [0, 1], value: 0, expected: 0.5 },
  { name: "§6.2 [0,1]->[-1e6,1e6] map(0.5) is 0 (range bounds)", domain: [0, 1], range: [-1e6, 1e6], value: 0.5, expected: 0 },
  { name: "§6.2 [0,1]->[0,1] map(1e15) is 1e15 (value bound)", domain: [0, 1], range: [0, 1], value: 1e15, expected: 1e15 },
  { name: "§6.2 [0,1]->[0,1] map(-1e15) is -1e15 (value bound)", domain: [0, 1], range: [0, 1], value: -1e15, expected: -1e15 },
];

const constructorThrowCases: readonly ThrowCase[] = [
  { name: "domain end 1e20", call: () => linearScale([0, 1e20], [0, 1]), argument: /domain/ },
  { name: "domain start -1e20", call: () => linearScale([-1e20, 0], [0, 1]), argument: /domain/ },
  { name: "domain end 1e15 + 0.25 (one step outside)", call: () => linearScale([0, 1e15 + 0.25], [0, 1]), argument: /domain/ },
  { name: "domain start -1e15 - 0.25 (one step outside)", call: () => linearScale([-1e15 - 0.25, 0], [0, 1]), argument: /domain/ },
  { name: "domain start NaN", call: () => linearScale([Number.NaN, 1], [0, 1]), argument: /domain/ },
  { name: "domain end NaN", call: () => linearScale([0, Number.NaN], [0, 1]), argument: /domain/ },
  { name: "domain end Infinity", call: () => linearScale([0, Number.POSITIVE_INFINITY], [0, 1]), argument: /domain/ },
  { name: "domain start -Infinity", call: () => linearScale([Number.NEGATIVE_INFINITY, 0], [0, 1]), argument: /domain/ },
  { name: "zero-width domain outside bounds", call: () => linearScale([1e20, 1e20], [0, 1]), argument: /domain/ },
  { name: "range end 1e7", call: () => linearScale([0, 1], [0, 1e7]), argument: /range/ },
  { name: "range start -1e7", call: () => linearScale([0, 1], [-1e7, 0]), argument: /range/ },
  { name: "range end 1e20", call: () => linearScale([0, 1], [0, 1e20]), argument: /range/ },
  { name: "range start -1e20", call: () => linearScale([0, 1], [-1e20, 0]), argument: /range/ },
  { name: "range end 1e6 + 0.001 (one step outside)", call: () => linearScale([0, 1], [0, 1e6 + 0.001]), argument: /range/ },
  { name: "range start -1e6 - 0.001 (one step outside)", call: () => linearScale([0, 1], [-1e6 - 0.001, 0]), argument: /range/ },
  { name: "range start NaN", call: () => linearScale([0, 1], [Number.NaN, 1]), argument: /range/ },
  { name: "range end NaN", call: () => linearScale([0, 1], [0, Number.NaN]), argument: /range/ },
  { name: "range end Infinity", call: () => linearScale([0, 1], [0, Number.POSITIVE_INFINITY]), argument: /range/ },
  { name: "range start -Infinity", call: () => linearScale([0, 1], [Number.NEGATIVE_INFINITY, 0]), argument: /range/ },
  { name: "domain is checked before range (both invalid)", call: () => linearScale([Number.NaN, 0], [1e20, 0]), argument: /domain/ },
];

const mapThrowValues: readonly { readonly name: string; readonly value: number }[] = [
  { name: "NaN", value: Number.NaN },
  { name: "Infinity", value: Number.POSITIVE_INFINITY },
  { name: "-Infinity", value: Number.NEGATIVE_INFINITY },
  { name: "1e20", value: 1e20 },
  { name: "-1e20", value: -1e20 },
  { name: "1e15 + 0.25 (one step outside)", value: 1e15 + 0.25 },
  { name: "-1e15 - 0.25 (one step outside)", value: -1e15 - 0.25 },
];

const close = (actual: number, expected: number): boolean =>
  Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected));

describe("§6.2 linearScale: map", () => {
  it.each(mapCases)("$name", ({ domain, range, value, expected }) => {
    expect(linearScale(domain, range).map(value)).toBe(expected);
  });

  it("§6.2 never returns -0: [0,5]->[0,-100] map(0)", () => {
    expect(Object.is(linearScale([0, 5], [0, -100]).map(0), 0)).toBe(true);
  });

  it("§6.2 never returns -0: zero-width range [-0,-0]", () => {
    expect(Object.is(linearScale([0, 5], [-0, -0]).map(2), 0)).toBe(true);
  });

  it("§6.2 never returns -0: zero-width domain with range [-0,-0]", () => {
    expect(Object.is(linearScale([3, 3], [-0, -0]).map(1), 0)).toBe(true);
  });

  it("§6.2 never returns -0: zero-width domain with range [-1,1]", () => {
    expect(Object.is(linearScale([3, 3], [-1, 1]).map(1), 0)).toBe(true);
  });

  it("§6.2 never returns -0: zero-width range [0,0] with a negative value", () => {
    expect(Object.is(linearScale([0, 5], [0, 0]).map(-1), 0)).toBe(true);
  });
});

describe("§6.2 linearScale: argument checks", () => {
  it.each(constructorThrowCases)("§6.2 RangeError in linearScale: $name", ({ call, argument }) => {
    expect(call).toThrow(RangeError);
    expect(call).toThrow(argument);
  });

  it.each(mapThrowValues)("§6.2 RangeError in map: value $name", ({ value }) => {
    const scale = linearScale([0, 5], [100, 0]);
    expect(() => scale.map(value)).toThrow(RangeError);
    expect(() => scale.map(value)).toThrow(/value/);
  });

  it("§6.2 map checks the value even for a zero-width domain", () => {
    expect(() => linearScale([3, 3], [0, 1]).map(Number.NaN)).toThrow(RangeError);
  });

  it("§6.2 the bounds themselves are accepted", () => {
    expect(() => linearScale([-1e15, 1e15], [-1e6, 1e6])).not.toThrow();
    expect(() => linearScale([-1e15, 1e15], [-1e6, 1e6]).map(1e15)).not.toThrow();
    expect(() => linearScale([-1e15, 1e15], [-1e6, 1e6]).map(-1e15)).not.toThrow();
  });
});

describe("§6.2 linearScale: domain and range are copies", () => {
  it("§6.2 exposes the domain and range values", () => {
    const scale = linearScale([0, 5], [100, 0]);
    expect(scale.domain).toEqual([0, 5]);
    expect(scale.range).toEqual([100, 0]);
  });

  it("§6.2 mutating the input arrays after the call does not change domain or range", () => {
    const domain: [number, number] = [0, 5];
    const range: [number, number] = [100, 0];
    const scale = linearScale(domain, range);
    domain[0] = 99;
    domain[1] = 100;
    range[0] = -7;
    range[1] = -8;
    expect(scale.domain).toEqual([0, 5]);
    expect(scale.range).toEqual([100, 0]);
  });

  it("§6.2 domain and range are not the caller's array objects", () => {
    const domain: [number, number] = [0, 5];
    const range: [number, number] = [100, 0];
    const scale = linearScale(domain, range);
    expect(scale.domain).not.toBe(domain);
    expect(scale.range).not.toBe(range);
  });
});

describe("§6.2 linearScale: properties within the documented bounds", () => {
  const domainArbitrary = fc
    .tuple(fc.integer({ min: -1_000_000, max: 1_000_000 }), fc.integer({ min: 1, max: 1_000_000 }))
    .map(([d0, width]): [number, number] => [d0, d0 + width]);
  const rangeArbitrary = fc
    .tuple(
      fc.double({ min: -1e6, max: 1e6, noNaN: true }),
      fc.double({ min: -1e6, max: 1e6, noNaN: true }),
    )
    .map(([r0, r1]): [number, number] => [r0, r1]);
  const valueArbitrary = fc.double({ min: -1e9, max: 1e9, noNaN: true });

  it("§6.2 maps the domain ends to the range ends", () => {
    fc.assert(
      fc.property(domainArbitrary, rangeArbitrary, ([d0, d1], [r0, r1]) => {
        const scale = linearScale([d0, d1], [r0, r1]);
        expect(close(scale.map(d0), r0)).toBe(true);
        expect(close(scale.map(d1), r1)).toBe(true);
      }),
    );
  });

  it("§6.2 is monotonic in the direction of the range", () => {
    fc.assert(
      fc.property(
        domainArbitrary,
        rangeArbitrary,
        valueArbitrary,
        valueArbitrary,
        ([d0, d1], [r0, r1], a, b) => {
          const scale = linearScale([d0, d1], [r0, r1]);
          const low = Math.min(a, b);
          const high = Math.max(a, b);
          const direction = Math.sign(r1 - r0);
          const delta = scale.map(high) - scale.map(low);
          if (direction === 0) {
            expect(delta).toBe(0);
          } else {
            expect(delta * direction).toBeGreaterThanOrEqual(0);
          }
        },
      ),
    );
  });

  it("§6.2 follows r0 + ((v - d0) / (d1 - d0)) * (r1 - r0)", () => {
    fc.assert(
      fc.property(domainArbitrary, rangeArbitrary, valueArbitrary, ([d0, d1], [r0, r1], v) => {
        const expected = r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
        expect(close(linearScale([d0, d1], [r0, r1]).map(v), expected)).toBe(true);
      }),
    );
  });

  it("§6.2 a zero-width domain maps every value to the range midpoint", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1_000_000, max: 1_000_000 }),
        rangeArbitrary,
        valueArbitrary,
        (d, [r0, r1], v) => {
          expect(close(linearScale([d, d], [r0, r1]).map(v), (r0 + r1) / 2)).toBe(true);
        },
      ),
    );
  });

  it("§6.2 never returns -0 and is finite", () => {
    fc.assert(
      fc.property(domainArbitrary, rangeArbitrary, valueArbitrary, ([d0, d1], [r0, r1], v) => {
        const result = linearScale([d0, d1], [r0, r1]).map(v);
        expect(Number.isFinite(result)).toBe(true);
        expect(Object.is(result, -0)).toBe(false);
      }),
    );
  });
});
