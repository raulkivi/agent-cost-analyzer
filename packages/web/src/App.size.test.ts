// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The phase 3 exit criterion (architecture-plan.md): App.tsx is a shell
// under 200 lines that only routes and lays out. This is a limit, no longer
// a ratchet, and it must not be raised: new shell code goes to shell/ or to
// a feature. 941 lines before task 3.1, 564 before 3.9, 175 after it.
const APP_TSX_MAX_LINES = 199;

const app = resolve(dirname(fileURLToPath(import.meta.url)), "App.tsx");

describe("App.tsx size", () => {
  it(`stays at or under ${APP_TSX_MAX_LINES} lines`, () => {
    const lines = readFileSync(app, "utf8").split("\n").length - 1;
    expect(lines).toBeLessThanOrEqual(APP_TSX_MAX_LINES);
  });
});
