// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// The standalone-app images of docs/images that guide-screenshots.mts takes,
// with the viewport each is taken at. A clipped image (a tab bar, one button)
// still needs a viewport wide enough for the layout the clip is cut from.
export interface GuideShot {
  name: string;
  width: number;
  height: number;
}

const DESKTOP = { width: 1440, height: 900 } as const;
const WIDE = { width: 1600, height: 1000 } as const;

export const GUIDE_SHOTS: readonly GuideShot[] = [
  { name: "landing-page", ...DESKTOP },
  { name: "learn-scenario", ...DESKTOP },
  { name: "guide-trigger-tag", ...DESKTOP },
  { name: "guide-scrubber", ...DESKTOP },
  { name: "guide-search", ...DESKTOP },
  { name: "guide-advice-trigger-bar", ...WIDE },
  { name: "guide-advice-export-dialog", ...WIDE },
  { name: "guide-analyze-provider-select", ...DESKTOP },
  { name: "guide-config-banner", ...DESKTOP },
  { name: "guide-config-ok", ...DESKTOP },
  { name: "guide-analyze-table", ...DESKTOP },
  { name: "analyze-tabs", ...DESKTOP },
  { name: "guide-analyze-explanation", ...DESKTOP },
  { name: "guide-analyze-systemprompt", ...WIDE },
  { name: "guide-analyze-tools", ...DESKTOP },
  { name: "guide-system-prompt-inspector", ...WIDE },
  { name: "guide-empty-learn", ...DESKTOP },
  { name: "guide-empty-analyze", ...DESKTOP },
  { name: "audit-session", ...DESKTOP },
  { name: "audit-all-sessions", ...DESKTOP },
];

// No names means all of them. The docs write the names with `.png`, so that is accepted too.
export function selectGuideShots(requested: readonly string[]): GuideShot[] {
  if (requested.length === 0) return [...GUIDE_SHOTS];
  const wanted = new Set(requested.map((name) => name.replace(/\.png$/, "")));
  const unknown = [...wanted].filter((name) => !GUIDE_SHOTS.some((shot) => shot.name === name));
  if (unknown.length > 0) throw new Error(`Unknown shot ${unknown.join(", ")}. Known: ${GUIDE_SHOTS.map((shot) => shot.name).join(", ")}`);
  return GUIDE_SHOTS.filter((shot) => wanted.has(shot.name));
}
