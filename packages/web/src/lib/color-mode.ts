// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { parseThemePreference, resolveThemeMode, type SystemPreferences, type ThemeMode, type ThemePreference } from "./theme-mode.js";

// Storage and DOM side of the theme setting. What the preferences are and how
// Auto resolves lives in theme-mode.ts, the one source of truth the pre-paint
// script in index.html mirrors.
export const COLOR_MODE_STORAGE_KEY = "aca.colorMode";

export interface ColorModeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const PREFERS_DARK_QUERY = "(prefers-color-scheme: dark)";
export const PREFERS_MORE_CONTRAST_QUERY = "(prefers-contrast: more)";

type MatchMedia = (query: string) => { matches: boolean };

// jsdom and very old webviews have no matchMedia: no preference then.
export function readSystemPreferences(matchMedia: MatchMedia | undefined): SystemPreferences {
  return {
    prefersDark: matchMedia?.(PREFERS_DARK_QUERY).matches ?? false,
    prefersMoreContrast: matchMedia?.(PREFERS_MORE_CONTRAST_QUERY).matches ?? false,
  };
}

// Storage can be missing or throw (blocked site data, private windows,
// sandboxed iframes); the preference then just doesn't persist.
export function readColorModePreference(storage: ColorModeStorage | null): ThemePreference {
  try {
    return parseThemePreference(storage?.getItem(COLOR_MODE_STORAGE_KEY));
  } catch {
    return "auto";
  }
}

export function writeColorModePreference(storage: ColorModeStorage | null, preference: ThemePreference): void {
  try {
    storage?.setItem(COLOR_MODE_STORAGE_KEY, preference);
  } catch {
    // Not persisted; the switch still works for this page view.
  }
}

export function applyColorMode(root: HTMLElement, mode: ThemeMode): void {
  root.dataset.colorMode = mode;
}

// Runs before the first render so the page never paints in the wrong
// scheme. Skipped where the host owns the colours (VS Code webview).
export function initColorMode(
  enabled: boolean,
  root: HTMLElement,
  storage: ColorModeStorage | null,
  system: SystemPreferences,
): void {
  if (!enabled) return;
  applyColorMode(root, resolveThemeMode(readColorModePreference(storage), system));
}

