// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// A ratchet on the shell's size (architecture-plan.md, phase 3): App.tsx may
// shrink but not grow. Each feature extraction (3.2 to 3.8) lowers the limit
// to the new line count in the same change; step 3.9 sets the final limit,
// a shell under 200 lines. 941 lines before 3.1 (session turns).
const APP_TSX_MAX_LINES = 175;

const app = resolve(dirname(fileURLToPath(import.meta.url)), "App.tsx");

describe("App.tsx size", () => {
  it(`stays at or under ${APP_TSX_MAX_LINES} lines`, () => {
    const lines = readFileSync(app, "utf8").split("\n").length - 1;
    expect(lines).toBeLessThanOrEqual(APP_TSX_MAX_LINES);
  });
});
