// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import {
  THEME_PREFERENCES,
  parseThemePreference,
  resolveThemeMode,
} from "./theme-mode.js";

const sys = (prefersDark: boolean, prefersMoreContrast: boolean) => ({
  prefersDark,
  prefersMoreContrast,
});

describe("theme-mode acceptance", () => {
  it("lists the five preferences in order", () => {
    expect([...THEME_PREFERENCES]).toEqual([
      "auto",
      "light",
      "dark",
      "paper",
      "contrast",
    ]);
    expect(Object.isFrozen(THEME_PREFERENCES)).toBe(true);
  });

  it.each([
    [false, false, "light"],
    [true, false, "dark"],
    [false, true, "contrast"],
    [true, true, "contrast"],
  ] as const)("auto with dark=%s contrast=%s is %s", (d, c, mode) => {
    expect(resolveThemeMode("auto", sys(d, c))).toBe(mode);
  });

  it.each(["light", "dark", "paper", "contrast"] as const)(
    "explicit %s ignores the system",
    (p) => {
      for (const d of [false, true])
        for (const c of [false, true])
          expect(resolveThemeMode(p, sys(d, c))).toBe(p);
    },
  );

  it.each([
    "",
    "Auto",
    "LIGHT",
    " dark",
    "paper ",
    "high-contrast",
    "sepia",
    null,
    undefined,
    1,
    {},
    [],
  ])("rejects preference %j with a TypeError", (p) => {
    expect(() => resolveThemeMode(p as never, sys(false, false))).toThrow(
      TypeError,
    );
  });

  it.each([
    [null],
    [undefined],
    [{}],
    [{ prefersDark: true }],
    [{ prefersMoreContrast: true }],
    [{ prefersDark: 1, prefersMoreContrast: false }],
    [{ prefersDark: false, prefersMoreContrast: "true" }],
    [{ prefersDark: null, prefersMoreContrast: false }],
  ])("rejects system %j with a TypeError", (s) => {
    expect(() => resolveThemeMode("auto", s as never)).toThrow(TypeError);
    expect(() => resolveThemeMode("paper", s as never)).toThrow(TypeError);
  });

  it("does not change its arguments", () => {
    const s = Object.freeze(sys(true, true));
    expect(resolveThemeMode("auto", s)).toBe("contrast");
  });

  it.each(["auto", "light", "dark", "paper", "contrast"] as const)(
    "parses %s",
    (p) => {
      expect(parseThemePreference(p)).toBe(p);
    },
  );

  it.each([
    "",
    "Auto",
    "DARK",
    " paper",
    "contrast ",
    "high-contrast",
    "x".repeat(100000),
    null,
    undefined,
    0,
    1e20,
    true,
    {},
    [],
    ["dark"],
  ])("parses an unknown value as auto", (v) => {
    expect(parseThemePreference(v)).toBe("auto");
  });

  it("never throws from parseThemePreference", () => {
    const hostile = {
      toString() {
        throw new Error("no");
      },
    };
    expect(parseThemePreference(hostile)).toBe("auto");
  });
});
