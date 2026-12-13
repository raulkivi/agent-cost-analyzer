// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const srcDir = path.dirname(fileURLToPath(import.meta.url));

function readTheme(): string {
  return readFileSync(path.join(srcDir, "theme.css"), "utf-8").replace(/\/\*[\s\S]*?\*\//g, "");
}

// The body of the first `@media <query> { … }` block, nested braces and all.
function mediaBlock(css: string, query: RegExp): string | undefined {
  const match = new RegExp(`@media\\s*${query.source}\\s*\\{`).exec(css);
  if (!match) return undefined;
  let depth = 1;
  let index = match.index + match[0].length;
  const start = index;
  while (depth > 0 && index < css.length) {
    if (css[index] === "{") depth++;
    if (css[index] === "}") depth--;
    index++;
  }
  return css.slice(start, index - 1);
}

describe("theme.css (vscode-extension.md §3.5)", () => {
  it("loads no remote stylesheet or font (constraint 1, G12)", () => {
    const css = readTheme();

    expect(css).not.toContain("fonts.googleapis.com");
    expect(css).not.toMatch(/@import[^;]*(https?:)?\/\//);
  });

  // The medium layout's side drawer is fixed over the page; a modal dialog
  // opened while it's open must sit above it.
  it("stacks the dialog backdrop above the side drawer", () => {
    const css = readTheme();
    const zIndex = (selector: string) =>
      Number(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&")}\\s*\\{[^}]*z-index:\\s*(\\d+)`).exec(css)?.[1] ?? NaN);

    expect(zIndex(".dialog-backdrop")).toBeGreaterThan(zIndex(".drawer--side"));
  });

  // Step 14.7's UI check: an .sr-only label (position: absolute) in a table
  // inside a .table-scroll box was placed against the page, not the box, so
  // a wide table's last header widened the whole page past a 600 px panel.
  // The scroll box has to be the label's containing block.
  it("makes the table scroll box the containing block of its visually hidden labels", () => {
    const css = readTheme();
    const rule = /\.table-scroll\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(rule).toMatch(/overflow-x:\s*auto/);
    expect(rule).toMatch(/position:\s*relative/);
  });

  // The row clips overflow-x, which makes overflow-y auto too: a tab hanging
  // 1px over a border-bottom made every row scrollable vertically. The hairline
  // is an inset shadow instead, so nothing sticks out of the row.
  it("draws the tab row's hairline as an inset shadow, with no tab margin hanging over it", () => {
    const css = readTheme();
    const row = /\.tabs\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    const tab = /\.tab\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(row).toMatch(/box-shadow:\s*inset 0 -1px 0 var\(--color-border\)/);
    expect(row).not.toMatch(/border-bottom/);
    expect(tab).not.toMatch(/margin-bottom/);
  });

  describe("reduced motion", () => {
    const block = () => mediaBlock(readTheme(), /\(prefers-reduced-motion:\s*reduce\)/);

    it("has a prefers-reduced-motion: reduce block", () => {
      expect(block()).toBeDefined();
    });

    it("turns off every transition and animation, including progress animation, on every element", () => {
      const css = block() ?? "";

      expect(css).toMatch(/\*\s*,\s*\*::before\s*,\s*\*::after\s*\{/);
      expect(css).toMatch(/transition:\s*none\s*!important/);
      expect(css).toMatch(/animation:\s*none\s*!important/);
    });

    it("turns off smooth scrolling", () => {
      expect(block() ?? "").toMatch(/scroll-behavior:\s*auto\s*!important/);
    });
  });

  // Phase 17 density pass: compact scale in every host.
  describe("density", () => {
    const rule = (selector: string) =>
      new RegExp(`(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{([^}]*)\\}`).exec(readTheme())?.[1] ?? "";

    it("uses the compact spacing scale", () => {
      const css = readTheme();
      const scale = { 1: "2px", 2: "4px", 3: "6px", 4: "8px", 6: "12px", 8: "16px" };
      for (const [step, value] of Object.entries(scale)) {
        expect(css).toMatch(new RegExp(`--space-${step}:\\s*${value};`));
      }
    });

    it("sets body text to 13px", () => {
      expect(rule("body")).toMatch(/font-size:\s*13px/);
    });

    it("keeps table cells to 4px 8px padding", () => {
      expect(rule(".table th")).toMatch(/padding:\s*var\(--space-2\) var\(--space-4\)/);
      expect(rule(".table td")).toMatch(/padding:\s*var\(--space-2\) var\(--space-4\)/);
    });

    it("keeps KPI tiles to an 18px value and 11px label", () => {
      expect(rule(".stat-tile-value")).toMatch(/font-size:\s*18px/);
      expect(rule(".stat-tile-label")).toMatch(/font-size:\s*11px/);
      expect(rule(".stat-tiles-footnote")).toMatch(/font-size:\s*11px/);
    });

    it("caps the savings row title column so the amount sits beside it", () => {
      expect(rule(".savings-row-button")).toMatch(/grid-template-columns:\s*auto minmax\(0, 52rem\) minmax\(12rem, 1fr\)/);
      expect(rule(".savings-row-button")).toMatch(/padding:\s*var\(--space-2\) var\(--space-3\)/);
    });

    it("compacts segmented options and inputs", () => {
      expect(rule(".seg-opt")).toMatch(/padding:\s*0 10px/);
      expect(rule(".input")).toMatch(/min-height:\s*var\(--size-control, 28px\)/);
    });
  });
});
