// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { GUIDE_SHOTS, selectGuideShots } from "./guide-shots.ts";

describe("GUIDE_SHOTS", () => {
  it("lists the 20 standalone-app images, each name once, in kebab case without an extension", () => {
    const names = GUIDE_SHOTS.map((shot) => shot.name);
    expect(names).toHaveLength(20);
    expect(new Set(names).size).toBe(20);
    for (const name of names) expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("gives every shot a positive whole-pixel viewport", () => {
    for (const { width, height } of GUIDE_SHOTS) {
      expect(Number.isInteger(width) && width > 0).toBe(true);
      expect(Number.isInteger(height) && height > 0).toBe(true);
    }
  });
});

describe("selectGuideShots", () => {
  it("returns every shot when none is requested", () => {
    expect(selectGuideShots([])).toEqual(GUIDE_SHOTS);
  });

  it("returns the requested shots in table order, whatever order they were asked in", () => {
    const [first, second] = GUIDE_SHOTS;
    expect(selectGuideShots([second!.name, first!.name]).map((shot) => shot.name)).toEqual([first!.name, second!.name]);
  });

  it("accepts a name with the .png extension the docs use", () => {
    expect(selectGuideShots([`${GUIDE_SHOTS[0]!.name}.png`])).toEqual([GUIDE_SHOTS[0]]);
  });

  it("refuses an unknown name and lists the known ones", () => {
    expect(() => selectGuideShots(["no-such-shot"])).toThrow(/no-such-shot.*landing-page/s);
  });
});
