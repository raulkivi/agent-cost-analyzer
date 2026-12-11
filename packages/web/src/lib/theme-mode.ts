// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

export type ThemePreference = "auto" | "light" | "dark" | "paper" | "contrast";
export type ThemeMode = "light" | "dark" | "paper" | "contrast";

export interface SystemPreferences {
  readonly prefersDark: boolean;
  readonly prefersMoreContrast: boolean;
}

export const THEME_PREFERENCES: readonly ThemePreference[] = Object.freeze([
  "auto",
  "light",
  "dark",
  "paper",
  "contrast",
] as const);

// Membership check via indexOf keeps matching exact and case-sensitive:
// normalizing (" trim / toLowerCase") would silently accept values stored
// with stray whitespace or wrong case that the UI never offered.
function isThemePreference(value: unknown): value is ThemePreference {
  return (
    typeof value === "string" &&
    THEME_PREFERENCES.indexOf(value as ThemePreference) !== -1
  );
}

export function parseThemePreference(stored: unknown): ThemePreference {
  // Only exact strings are trusted; typeof is checked before anything else
  // so a value with a throwing toString can never reach coercion.
  return isThemePreference(stored) ? stored : "auto";
}

export function resolveThemeMode(
  preference: ThemePreference,
  system: SystemPreferences,
): ThemeMode {
  // Validation runs first, before any resolution logic, so callers get a
  // loud failure rather than a quietly defaulted mode.
  if (!isThemePreference(preference)) {
    throw new TypeError("Invalid theme preference");
  }
  if (
    typeof system !== "object" ||
    system === null ||
    typeof system.prefersDark !== "boolean" ||
    typeof system.prefersMoreContrast !== "boolean"
  ) {
    throw new TypeError("Invalid system preferences");
  }

  if (preference === "auto") {
    // prefersMoreContrast wins over prefersDark: accessibility intent is
    // stronger evidence than a bare dark-scheme hint. "auto" never yields
    // "paper" because paper is a deliberate choice, not a system default.
    if (system.prefersMoreContrast) return "contrast";
    if (system.prefersDark) return "dark";
    return "light";
  }
  return preference;
}
