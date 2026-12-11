// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useEffect, useState } from "react";
import {
  applyColorMode,
  PREFERS_DARK_QUERY,
  PREFERS_MORE_CONTRAST_QUERY,
  readColorModePreference,
  readSystemPreferences,
  writeColorModePreference,
} from "./color-mode.js";
import { resolveThemeMode, type ThemePreference } from "./theme-mode.js";

function localStorageOrNull(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// `enabled` is false where the host owns the colours (VS Code webview):
// nothing is read, applied or listened to there.
export function useColorMode(enabled = true) {
  const [preference, setPreferenceState] = useState<ThemePreference>(() =>
    enabled ? readColorModePreference(localStorageOrNull()) : "auto",
  );

  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    const matchMedia = window.matchMedia?.bind(window);
    applyColorMode(root, resolveThemeMode(preference, readSystemPreferences(matchMedia)));
    // Only Auto tracks the OS; an explicit choice must not flip under it.
    if (preference !== "auto" || !matchMedia) return;
    // Auto depends on two OS preferences, so either one re-resolves it.
    const queries = [matchMedia(PREFERS_DARK_QUERY), matchMedia(PREFERS_MORE_CONTRAST_QUERY)];
    const onChange = () => applyColorMode(root, resolveThemeMode("auto", readSystemPreferences(matchMedia)));
    for (const query of queries) query.addEventListener("change", onChange);
    return () => {
      for (const query of queries) query.removeEventListener("change", onChange);
    };
  }, [enabled, preference]);

  const setPreference = (next: ThemePreference) => {
    writeColorModePreference(localStorageOrNull(), next);
    setPreferenceState(next);
  };

  return { preference, setPreference };
}
