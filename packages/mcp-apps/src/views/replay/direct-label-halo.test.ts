// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// A series' direct label sits at its last drawn point, and the band of the
// other series' unknown turn can lie right behind it ("Simulated" over the
// hatch when the measured figure of the last turn is unknown). A halo in the
// page's own ground color keeps the bold text legible over any hatch.
const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "replay.css"), "utf8");

describe("the replay chart's direct labels", () => {
  it("are painted over a halo in the ground color, stroke first", () => {
    const rule = /\.rp-label\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toContain("paint-order: stroke");
    expect(rule).toMatch(/stroke:\s*var\(--color-background-primary/);
    expect(rule).toMatch(/stroke-width:\s*\d/);
  });
});
