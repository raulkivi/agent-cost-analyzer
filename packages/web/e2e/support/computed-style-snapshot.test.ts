// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { STYLE_PROPERTIES, diffStyles, packStyles, unpackStyles } from "./computed-style-snapshot.js";

const values = (over: Partial<Record<(typeof STYLE_PROPERTIES)[number], string>> = {}): string[] =>
  STYLE_PROPERTIES.map((property) => over[property] ?? "none");

describe("packStyles and unpackStyles", () => {
  it("round-trips a flat map of element paths", () => {
    const flat = {
      "body:1": values({ color: "rgb(0, 0, 0)" }),
      "body:1>div.app:1": values({ color: "rgb(0, 0, 0)" }),
      "body:1>div.app:1>p.note:1": values({ color: "rgb(1, 2, 3)" }),
      "body:1>div.app:1>p.note:2": values({ color: "rgb(1, 2, 3)" }),
    };
    expect(unpackStyles(packStyles(flat))).toEqual(flat);
  });

  it("stores each distinct set of values once", () => {
    const flat = { "a:1": values(), "a:1>b:1": values(), "a:1>b:2": values({ color: "red" }) };
    expect(packStyles(flat).styles).toHaveLength(2);
  });
});

describe("diffStyles", () => {
  const base = { "body:1": values(), "body:1>p:1": values({ color: "red" }) };

  it("is empty for equal maps", () => {
    expect(diffStyles(base, { ...base })).toEqual([]);
  });

  it("names the element and the property that changed", () => {
    const changed = { ...base, "body:1>p:1": values({ color: "blue" }) };
    expect(diffStyles(base, changed)).toEqual(["body:1>p:1 color: expected red, got blue"]);
  });

  it("reports elements that appeared or disappeared", () => {
    expect(diffStyles(base, { "body:1": base["body:1"]! })).toEqual(["body:1>p:1 is gone"]);
    expect(diffStyles({ "body:1": base["body:1"]! }, base)).toEqual(["body:1>p:1 is new"]);
  });
});
