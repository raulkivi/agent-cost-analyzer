// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
export type DensityPreference = "dense" | "comfortable";

export const DENSITY_STORAGE_KEY = "aca.density";

export interface DensityStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const PREFERENCES: readonly DensityPreference[] = ["dense", "comfortable"];

// Storage can be missing or throw (blocked site data, private windows,
// sandboxed iframes); the preference then just doesn't persist. Anything
// unrecognized is Dense, today's layout.
export function readDensityPreference(storage: DensityStorage | null): DensityPreference {
  try {
    const stored = storage?.getItem(DENSITY_STORAGE_KEY);
    return PREFERENCES.find((preference) => preference === stored) ?? "dense";
  } catch {
    return "dense";
  }
}

export function writeDensityPreference(storage: DensityStorage | null, preference: DensityPreference): void {
  try {
    storage?.setItem(DENSITY_STORAGE_KEY, preference);
  } catch {
    // Not persisted; the switch still works for this page view.
  }
}

export function applyDensity(root: HTMLElement, preference: DensityPreference): void {
  root.dataset.density = preference;
}

// Runs before the first render so the page never jumps. Skipped where the
// host owns the layout (VS Code webview, MCP Apps), like the color mode.
export function initDensity(enabled: boolean, root: HTMLElement, storage: DensityStorage | null): void {
  if (!enabled) return;
  applyDensity(root, readDensityPreference(storage));
}
