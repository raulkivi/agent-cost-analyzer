// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { MAX_WEIGHT_LIMIT } from "./lru-session-store.js";
import {
  ARRAY_HEADER_BYTES,
  OBJECT_HEADER_BYTES,
  SLOT_BYTES,
  STRING_HEADER_BYTES,
  estimateRetainedBytes,
} from "./retained-size.js";

// The detail tier's weight (session-cache.md §4): an estimate of the heap a
// built value holds, from its shape alone, so the same value always weighs the same.

describe("estimateRetainedBytes", () => {
  it("weighs a string at two bytes per UTF-16 unit plus a header, an upper bound for V8", () => {
    expect(estimateRetainedBytes("")).toBe(STRING_HEADER_BYTES);
    expect(estimateRetainedBytes("abc")).toBe(STRING_HEADER_BYTES + 6);
    expect(estimateRetainedBytes("é→")).toBe(STRING_HEADER_BYTES + 4);
  });

  it("weighs numbers, booleans, null and undefined as their slot only, so a lone one weighs the minimum, 1", () => {
    for (const value of [0, 1.5, -1e20, Number.NaN, true, false, null, undefined]) {
      expect(estimateRetainedBytes(value)).toBe(1);
    }
  });

  it("weighs an object as its header, one slot per own property and its values", () => {
    expect(estimateRetainedBytes({})).toBe(OBJECT_HEADER_BYTES);
    expect(estimateRetainedBytes({ a: 1, b: true })).toBe(OBJECT_HEADER_BYTES + 2 * SLOT_BYTES);
    expect(estimateRetainedBytes({ a: "xy" })).toBe(OBJECT_HEADER_BYTES + SLOT_BYTES + STRING_HEADER_BYTES + 4);
  });

  it("weighs an array as its header, one slot per element and its values", () => {
    expect(estimateRetainedBytes([])).toBe(ARRAY_HEADER_BYTES);
    expect(estimateRetainedBytes([1, 2, 3])).toBe(ARRAY_HEADER_BYTES + 3 * SLOT_BYTES);
    expect(estimateRetainedBytes([{}])).toBe(ARRAY_HEADER_BYTES + SLOT_BYTES + OBJECT_HEADER_BYTES);
  });

  it("counts an object reached twice once, and ends on a cycle", () => {
    const shared = { text: "x".repeat(1_000) };
    const once = estimateRetainedBytes([shared]);
    const twice = estimateRetainedBytes([shared, shared]);
    expect(twice - once).toBe(SLOT_BYTES);

    const cyclic: { self?: unknown } = {};
    cyclic.self = cyclic;
    expect(estimateRetainedBytes(cyclic)).toBe(OBJECT_HEADER_BYTES + SLOT_BYTES);
  });

  it("walks a nesting deeper than the call stack allows", () => {
    let deep: unknown = "leaf";
    for (let depth = 0; depth < 200_000; depth += 1) deep = [deep];
    expect(estimateRetainedBytes(deep)).toBe(200_000 * (ARRAY_HEADER_BYTES + SLOT_BYTES) + STRING_HEADER_BYTES + 8);
  });

  it("weighs the entries of a Map and a Set", () => {
    const map = new Map([["k", 1]]);
    const set = new Set(["k"]);
    expect(estimateRetainedBytes(map)).toBeGreaterThan(estimateRetainedBytes(new Map()));
    expect(estimateRetainedBytes(set)).toBeGreaterThan(estimateRetainedBytes(new Set()));
  });

  it("is deterministic: equal shapes weigh the same, whatever their key order or freezing", () => {
    const a = { turns: [{ text: "hello", n: 1 }], id: "s" };
    const b = Object.freeze({ id: "s", turns: [{ n: 1, text: "hello" }] });
    expect(estimateRetainedBytes(a)).toBe(estimateRetainedBytes(b));
  });

  it("grows with the text a value holds, not with anything outside it", () => {
    const small = estimateRetainedBytes([{ id: "s", turns: [{ userMessage: "x".repeat(10) }] }]);
    const large = estimateRetainedBytes([{ id: "s", turns: [{ userMessage: "x".repeat(10_000) }] }]);
    expect(large - small).toBe(2 * (10_000 - 10));
  });

  it("returns an integer from 1 to the store's weight limit", () => {
    const weight = estimateRetainedBytes([{ a: 1 }]);
    expect(Number.isInteger(weight)).toBe(true);
    expect(weight).toBeGreaterThanOrEqual(1);
    expect(weight).toBeLessThanOrEqual(MAX_WEIGHT_LIMIT);
  });
});
