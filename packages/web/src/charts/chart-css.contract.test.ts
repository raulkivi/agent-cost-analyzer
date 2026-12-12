// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { declaredProperties, parseRules } from "../test-support/css-rules.js";

// Ledger v2 migration step 10, charts group: the spec's ChartTooltip,
// BarChart and CostOverTime rules (docs/plans/ledger-v2/design-system/components/)
// against what theme.css declares for the app's chart class names
// (.chart-grid, .chart-baseline, .chart-tooltip*, .chart-band*, .hbar-*).

const srcDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const themeCss = readFileSync(path.join(srcDir, "theme.css"), "utf-8");
const tokensCss = readFileSync(path.join(srcDir, "../../ui-kit/src/tokens/tokens.css"), "utf-8");

function expectDeclared(selector: string, expected: Record<string, string>): void {
  const actual = declaredProperties(themeCss, selector);
  for (const [property, value] of Object.entries(expected)) expect(actual.get(property), `${selector} { ${property} }`).toBe(value);
}

describe("chart frame", () => {
  it("draws grid lines in the border role and the baseline in the strong border role", () => {
    expectDeclared(".chart-grid", { stroke: "var(--color-border)" });
    expectDeclared(".chart-baseline", { stroke: "var(--color-border-strong)" });
  });

  it("paints the hover band with the hover wash and the selected band with the accent tint", () => {
    const text = themeCss.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(text).toMatch(/\.chart-column:hover \.chart-band, \.chart-column:focus-visible \.chart-band \{ fill: var\(--color-wash-hover\); \}/);
    expect(text).toMatch(/\.chart-band--selected, \.chart-column:hover \.chart-band--selected \{ fill: var\(--color-accent-tint\); \}/);
    expectDeclared(".chart-column:focus-visible .chart-band", { stroke: "var(--color-focus)", "stroke-width": "2" });
  });
});

describe("ChartTooltip", () => {
  it("takes the overlay ground, a strong edge and the overlay shadow", () => {
    expectDeclared(".chart-tooltip", {
      background: "var(--color-surface-overlay)",
      border: "1px solid var(--color-border-strong)",
      "box-shadow": "var(--shadow-overlay)",
      color: "var(--color-text)",
      "pointer-events": "none",
    });
  });

  it("has a title row, tabular value rows and a muted footer behind a hairline", () => {
    expectDeclared(".chart-tooltip-title", { "font-weight": "600" });
    expectDeclared(".chart-tooltip-row", { display: "grid", "font-variant-numeric": "tabular-nums" });
    expectDeclared(".chart-tooltip-foot", { color: "var(--color-text-muted)", "border-top": "1px solid var(--color-border)" });
  });

  it("keeps the price-change popover interactive, as it holds a table", () => {
    expectDeclared(".cost-marker-tooltip", { "pointer-events": "auto" });
  });
});

describe("BarChart", () => {
  it("sets bar thickness from size-bar, which is 12px, so Dense keeps today's height", () => {
    for (const selector of [".hbar-segment", ".hbar-gap", ".hbar-remainder"]) expectDeclared(selector, { height: "var(--size-bar)" });
    expect(tokensCss).toMatch(/--size-bar:12px;/);
    // No Comfortable override: the owner keeps the 12px bar there too.
    expect(themeCss).not.toMatch(/data-density="comfortable"\]\s+\.hbar/);
  });

  it("keeps the data end on the radius token, which is 0, so the end stays square", () => {
    expectDeclared(".hbar-segment:last-of-type", { "border-radius": "0 var(--radius-md) var(--radius-md) 0" });
    expect(tokensCss).toMatch(/--radius-md:0;/);
  });

  it("tints the selected row with the accent tint and hovers it with the hover wash", () => {
    expectDeclared(".hbar-row:hover", { background: "var(--color-wash-hover)" });
    expect(themeCss).toMatch(/\.hbar-row--selected, \.hbar-row--selected:hover \{ background: var\(--color-accent-tint\); \}/);
  });
});

describe("old color names", () => {
  // The chart and tooltip rules read roles, not the names theme.css aliases.
  const OLD = /--color-(?:neutral-\d+|accent-\d+|divider|bg)\b|--shadow-(?:sm|md|lg)\b/;
  const CHART_SELECTOR = /^(?:\.chart(?:-(?:grid|baseline|band|column|tooltip)[\w-]*)?|\.hbar[\w-]*|\.hbars|\.cost-tooltip|\.cost-marker-tooltip)\b/;

  it("are absent from the chart frame, tooltip and bar rules", () => {
    const offenders = parseRules(themeCss.replace(/\/\*[\s\S]*?\*\//g, ""))
      .filter((rule) => rule.selectors.some((selector) => CHART_SELECTOR.test(selector.replace(/^html\[data-color-mode\]\s+/, ""))))
      .flatMap((rule) => rule.declarations.filter(([, value]) => OLD.test(value)).map(([property, value]) => `${rule.selectors[0]} { ${property}: ${value} }`));
    expect(offenders).toEqual([]);
  });
});
