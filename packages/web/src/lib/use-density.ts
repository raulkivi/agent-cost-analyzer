// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useEffect, useState } from "react";
import { applyDensity, readDensityPreference, writeDensityPreference, type DensityPreference } from "./density.js";

function localStorageOrNull(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// `enabled` is false where the host owns the layout (VS Code webview, MCP
// Apps): nothing is read or applied there.
export function useDensity(enabled = true) {
  const [preference, setPreferenceState] = useState<DensityPreference>(() =>
    enabled ? readDensityPreference(localStorageOrNull()) : "dense",
  );

  useEffect(() => {
    if (enabled) applyDensity(document.documentElement, preference);
  }, [enabled, preference]);

  const setPreference = (next: DensityPreference) => {
    writeDensityPreference(localStorageOrNull(), next);
    setPreferenceState(next);
  };

  return { preference, setPreference };
}
