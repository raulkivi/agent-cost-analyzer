// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

import { describe, it, expect } from "vitest";
import {
  THEME_PREFERENCES,
  parseThemePreference,
  resolveThemeMode,
  type ThemeMode,
  type ThemePreference,
  type SystemPreferences,
} from "./theme-mode.js";

const ALL_SYSTEMS: SystemPreferences[] = [
  { prefersDark: false, prefersMoreContrast: false },
  { prefersDark: true, prefersMoreContrast: false },
  { prefersDark: false, prefersMoreContrast: true },
  { prefersDark: true, prefersMoreContrast: true },
];

describe("THEME_PREFERENCES", () => {
  it("holds the five preferences in order", () => {
    expect(THEME_PREFERENCES).toEqual([
      "auto",
      "light",
      "dark",
      "paper",
      "contrast",
    ]);
  });

  it("is frozen", () => {
    expect(Object.isFrozen(THEME_PREFERENCES)).toBe(true);
  });
});

describe("resolveThemeMode", () => {
  it("maps auto per system preferences", () => {
    expect(
      resolveThemeMode("auto", {
        prefersDark: false,
        prefersMoreContrast: false,
      }),
    ).toBe("light");
    expect(
      resolveThemeMode("auto", {
        prefersDark: true,
        prefersMoreContrast: false,
      }),
    ).toBe("dark");
    expect(
      resolveThemeMode("auto", {
        prefersDark: false,
        prefersMoreContrast: true,
      }),
    ).toBe("contrast");
    expect(
      resolveThemeMode("auto", {
        prefersDark: true,
        prefersMoreContrast: true,
      }),
    ).toBe("contrast");
  });

  it("returns each explicit preference unchanged for every system combination", () => {
    const explicit: ThemePreference[] = ["light", "dark", "paper", "contrast"];
    for (const preference of explicit) {
      for (const system of ALL_SYSTEMS) {
        expect(resolveThemeMode(preference, system)).toBe(
          preference as ThemeMode,
        );
      }
    }
  });

  it("works when system is a frozen object", () => {
    const frozen: SystemPreferences = Object.freeze({
      prefersDark: true,
      prefersMoreContrast: false,
    });
    expect(resolveThemeMode("auto", frozen)).toBe("dark");
  });

  it("throws TypeError for each invalid preference", () => {
    const system: SystemPreferences = {
      prefersDark: false,
      prefersMoreContrast: false,
    };
    const invalid: unknown[] = [
      "",
      "Auto",
      "LIGHT",
      " dark",
      "paper ",
      "sepia",
      null,
      undefined,
      1,
      {},
      [],
    ];
    for (const value of invalid) {
      expect(() => resolveThemeMode(value as ThemePreference, system)).toThrow(
        TypeError,
      );
    }
  });

  it("throws TypeError for each invalid system, with auto and with paper", () => {
    const invalidSystems: unknown[] = [
      null,
      undefined,
      {},
      { prefersDark: true },
      { prefersMoreContrast: true },
      { prefersDark: 1, prefersMoreContrast: false },
      { prefersDark: false, prefersMoreContrast: "true" },
    ];
    for (const system of invalidSystems) {
      expect(() =>
        resolveThemeMode("auto", system as SystemPreferences),
      ).toThrow(TypeError);
      expect(() =>
        resolveThemeMode("paper", system as SystemPreferences),
      ).toThrow(TypeError);
    }
  });
});

describe("parseThemePreference", () => {
  it("returns each valid preference unchanged", () => {
    for (const value of THEME_PREFERENCES) {
      expect(parseThemePreference(value)).toBe(value);
    }
  });

  it("returns auto for every invalid value", () => {
    // toString throws so any premature string conversion would surface loudly.
    const hostile = {
      toString() {
        throw new Error("toString must never run");
      },
    };
    const invalid: unknown[] = [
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
      false,
      {},
      [],
      ["dark"],
      hostile,
    ];
    for (const value of invalid) {
      expect(parseThemePreference(value)).toBe("auto");
    }
  });
});
