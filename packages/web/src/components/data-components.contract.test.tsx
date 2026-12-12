// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { parseRules } from "../test-support/css-rules.js";
import { PAYLOAD_TOKEN_COLORS } from "../lib/turn-payload-pretty.js";
import { AllowanceMeter } from "./allowance/AllowanceMeter.js";
import { ConfigWarningBanner } from "./ConfigWarningBanner.js";
import { StatTile } from "./ui/StatTile.js";
import { Blueprint } from "./ui/Blueprint.js";

// Ledger v2 migration step 7, group "data" (ListBox left out by owner decision 2026-12-12): the spec's component classes
// (docs/plans/ledger-v2/design-system/components/bundle.css) against what the
// components render and what theme.css declares for them. The app keeps its
// own class names where they predate the spec; the mapping is written next to
// each group:
//   .table-wrap -> .table-scroll   .payload -> .payload-pre   .meter -> .allowance-meter

const srcDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const rules = parseRules(readFileSync(path.join(srcDir, "theme.css"), "utf-8"));

// Every declaration for a selector, later rules winning, like the cascade for
// rules of equal specificity. Only exact selector lists count.
function declared(selector: string): Map<string, string> {
  return new Map(rules.filter((rule) => rule.selectors.includes(selector)).flatMap((rule) => rule.declarations));
}

function expectDeclared(selector: string, expected: Record<string, string>): void {
  const actual = declared(selector);
  for (const [property, value] of Object.entries(expected)) expect(actual.get(property), `${selector} { ${property} }`).toBe(value);
}

describe("DataTable contract", () => {
  it("styles headers as the overline on the surface, with a strong underline", () => {
    expectDeclared("html[data-color-mode] .table th", { "letter-spacing": "0.08em", "font-weight": "600", "text-transform": "uppercase", color: "var(--color-text-muted)" });
    expectDeclared(".table thead th", { background: "var(--color-surface)", "border-bottom": "1px solid var(--color-border-strong)", position: "sticky", top: "0" });
  });

  it("sets rows to the row size with hairlines, a hover ground and a selected rule", () => {
    // Dense rows stay as tall as their text (25px): the spec's 28px would push
    // the Dashboard past the Phase 17 budget (density.spec.ts), so only
    // Comfortable sets the row size, in the density block.
    expectDeclared(".table td", { padding: "var(--space-2) var(--space-4)", "border-bottom": "1px solid var(--color-border)" });
    // The parser splits :is(th, td) at the comma, so read the rule as text.
    expect(readFileSync(path.join(srcDir, "theme.css"), "utf-8")).toMatch(/html\[data-density="comfortable"\] \.table :is\(th, td\) \{ height: var\(--size-row\); \}/);
    expectDeclared(".table tbody tr:hover", { background: "var(--color-surface)" });
    expectDeclared('.table tbody tr[aria-selected="true"]', { background: "var(--color-accent-tint)", "box-shadow": "inset 2px 0 0 var(--color-accent)" });
    expectDeclared(".table tbody tr:focus-visible", { outline: "2px solid var(--color-focus)", "outline-offset": "-2px" });
  });

  it("right-aligns numeric cells with tabular figures", () => {
    expectDeclared(".table td.num", { "text-align": "right", "font-variant-numeric": "tabular-nums" });
  });

  it("keeps the first column in view when a table scrolls sideways", () => {
    expectDeclared(".table-scroll .table td:first-child", { position: "sticky", left: "0" });
  });

  it("marks unknown figures muted and italic", () => {
    expectDeclared(".table .unknown", { color: "var(--color-text-muted)", "font-style": "italic" });
  });
});

describe("StatTile contract", () => {
  it("renders the spec's classes", () => {
    const { container } = render(<StatTile label="Cost" value="12.3" note="21 of 23 turns known" alert />);
    for (const name of ["stat-tile", "stat-tile-label", "stat-tile-value", "stat-tile-value--alert", "stat-tile-note"]) {
      expect(container.querySelector(`.${name}`), name).not.toBeNull();
    }
  });

  it("declares the tile, label, figure and note", () => {
    // Dense keeps its Phase 17 size (80px tiles); the spec's padding and 24px
    // figure apply in Comfortable only (density.spec.ts holds the budget).
    expectDeclared(".stat-tile", { background: "var(--color-surface)", border: "1px solid var(--color-border)" });
    expectDeclared("html[data-color-mode] .stat-tile-label", { "letter-spacing": "0.08em", "font-weight": "600" });
    expectDeclared(".stat-tile-value", { "font-weight": "500", "font-variant-numeric": "tabular-nums" });
    expectDeclared(".stat-tile-note", { "font-size": "11px", color: "var(--color-text-muted)" });
    expectDeclared(".stat-tile-value--alert", { color: "var(--color-danger-text)" });
    expectDeclared('html[data-density="comfortable"] .stat-tile', { padding: "var(--space-6) var(--space-8)" });
    expectDeclared('html[data-density="comfortable"] .stat-tile-value', { "font-size": "28px", "line-height": "34px" });
  });
});

describe("Banner contract", () => {
  const warning = {
    code: "retention-too-low",
    severity: "required",
    settingId: "a.b",
    currentValue: 1,
    recommendedValue: 2,
    message: "m",
    helpSteps: ["s"] as string[],
  } as const;

  it("renders a banner with a title and an icon, and no blueprint frame", () => {
    const { container } = render(<ConfigWarningBanner warnings={[warning]} onDismiss={vi.fn()} />);
    expect(container.querySelector('[role="alert"].banner')).not.toBeNull();
    expect(container.querySelector(".banner-title")).not.toBeNull();
    expect(container.querySelector(".banner-icon")).not.toBeNull();
    expect(container.querySelector(".blueprint")).toBeNull();
  });

  it("declares the info and error grounds and the icon colors", () => {
    expectDeclared(".banner", { background: "var(--color-accent-tint)", border: "1px solid var(--color-border)", padding: "var(--space-6)" });
    expectDeclared(".banner--error", { background: "var(--color-danger-tint)" });
    expectDeclared(".banner-title", { "font-weight": "600" });
    expectDeclared(".banner-icon", { width: "var(--size-icon)", height: "var(--size-icon)", color: "var(--color-accent-text)" });
    expectDeclared(".banner--error .banner-icon", { color: "var(--color-danger-text)" });
  });
});

describe("AllowanceMeter contract", () => {
  const meter = { fillPercent: 40, warnAtPercent: 80, openEnded: false, overflow: false };

  it.each(["normal", "near", "over"] as const)("renders the track, fill and limit tick at level %s", (level) => {
    const { container } = render(<AllowanceMeter meter={meter} level={level} />);
    expect(container.querySelector(`.allowance-meter.allowance-meter--${level}`)).not.toBeNull();
    expect(container.querySelector(".allowance-meter-fill")).not.toBeNull();
    expect(container.querySelector(".allowance-meter-tick")).not.toBeNull();
  });

  it("declares a 6px sunken track, a border-strong tick, and the three fills", () => {
    expectDeclared(".allowance-meter", { height: "6px", background: "var(--color-surface-sunken)", "--c": "var(--color-accent)" });
    expectDeclared(".allowance-meter-tick", { background: "var(--color-border-strong)" });
    expectDeclared(".allowance-meter--near", { "--c": "var(--color-text)" });
    expectDeclared(".allowance-meter--over", { "--c": "var(--color-danger-text)" });
  });
});

describe("PayloadView contract", () => {
  it("colors tokens with the JSON roles", () => {
    expect(PAYLOAD_TOKEN_COLORS).toMatchObject({
      key: "var(--color-json-key)",
      str: "var(--color-text)",
      num: "var(--color-json-literal)",
      punc: "var(--color-json-punct)",
    });
  });

  it("declares a mono block on the sunken ground", () => {
    expectDeclared(".payload-pre", {
      margin: "0",
      padding: "var(--space-4) var(--space-6)",
      font: "400 12px/18px var(--font-mono)",
      background: "var(--color-surface-sunken)",
      border: "1px solid var(--color-border)",
    });
  });
});

describe("Blueprint marks", () => {
  it("draws no corner marks on in-app cards", () => {
    const { container } = render(<Blueprint className="audit-section">x</Blueprint>);
    expect(container.querySelectorAll(".corner")).toHaveLength(0);
    expect(container.querySelector(".blueprint.audit-section")).not.toBeNull();
  });
});
