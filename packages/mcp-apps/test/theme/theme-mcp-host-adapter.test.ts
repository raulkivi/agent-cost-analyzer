// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  listRoles,
  unmappedRoles,
} from "@agent-cost-analyzer/ui-kit/tokens/adapter-roles";
import tokens from "@agent-cost-analyzer/ui-kit/tokens.json";
import { describe, expect, it } from "vitest";
import { parseRules } from "./css-vars.js";
import { BRAND_CSS, HOST_CSS } from "./host-sets.js";

// Ledger v2 phase 5, step 5 (docs/plans/ledger-v2/design-system/migration.md):
// the MCP Apps views never get html[data-color-mode], so a role resolves only
// if theme-mcp-host.css declares it on html[data-host="mcp-app"]. The
// [data-theme="light"] rule there sets only the view-* names, so it adds no role.
// A role either reads one of the spec's host style variables or takes the
// Ledger value, which brand.css (the only stylesheet with color literals)
// holds as --ledger-<role> for light and for html[data-theme="dark"].

const HOST_SELECTOR = 'html[data-host="mcp-app"]';
const DARK_SELECTOR = `${HOST_SELECTOR}[data-theme="dark"]`;
const roles = listRoles(tokens);

function declaredValues(css: string, selector: string): Map<string, string> {
  return new Map(
    parseRules(css)
      .filter((rule) => rule.selectors.includes(selector))
      .flatMap((rule) => rule.declarations)
      .filter(([name]) => name.startsWith("--")),
  );
}

const here = path.dirname(fileURLToPath(import.meta.url));
const tokensCss = readFileSync(path.resolve(here, "../../../ui-kit/src/tokens/tokens.css"), "utf8");
const ledger = (palette: "light" | "dark") => declaredValues(tokensCss, `html[data-color-mode="${palette}"]`);

const host = declaredValues(HOST_CSS, HOST_SELECTOR);
// The MCP Apps spec's color variables (--color-background-*, --color-text-*,
// --color-border-*, --color-ring-*), not a role such as --color-text-muted.
const HOST_VARIABLE = /var\(--color-(background|text|border|ring)-(primary|secondary|tertiary|inverse|ghost|info|danger|success|warning|disabled)\b/;
const ledgerName = (role: string) => `--ledger-${role.slice(2)}`;
// Step 12: a role that follows another role's host value, not tokens.json's
// parent. The old ramp name it replaces read that role here, and the view
// colors must not move (the parent role would give the Ledger value).
const FOLLOWS_OTHER_ROLE: Record<string, string> = {
  "--color-surface-selected": "var(--color-accent-tint)",
  "--color-accent-ink": "var(--color-accent-fill-active)",
};

describe("theme-mcp-host.css role completeness", () => {
  it('declares every role on html[data-host="mcp-app"]', () => {
    expect(unmappedRoles(roles, new Set(host.keys()))).toEqual([]);
  });

  it("maps each role to a host style variable, to brand.css's Ledger value, or to the role reference tokens.json uses in every theme", () => {
    const light = ledger("light");
    const dark = ledger("dark");
    for (const role of roles) {
      const value = host.get(role) ?? "";
      if (value === "transparent" || HOST_VARIABLE.test(value) || value === `var(${ledgerName(role)})` || value === FOLLOWS_OTHER_ROLE[role]) continue;
      expect(value, role).toBe(light.get(role));
      expect(value, role).toBe(dark.get(role));
    }
  });
});

describe("theme-mcp-host.css host roles", () => {
  it.each(Object.entries({
    "--color-border-hairline": "var(--color-border-primary, var(--brand-fb-divider))",
    "--color-border-frame": "var(--color-border-primary, var(--brand-fb-divider))",
    "--color-surface-detail": "color-mix(in srgb, var(--color-text-primary, var(--brand-fb-text)) 8%, var(--color-background-primary, var(--brand-fb-ground)))",
    ...FOLLOWS_OTHER_ROLE,
  }))("maps %s to the value its old ramp name had", (role, value) => {
    expect(host.get(role)).toBe(value);
  });

  it("holds no old ramp name", () => {
    expect(HOST_CSS).not.toMatch(/--color-(?:divider|control-border|neutral-100|accent-100|accent-600|accent-800)(?![\w-])/);
  });
});

describe("brand.css's Ledger values", () => {
  const used = [...new Set([...HOST_CSS.matchAll(/var\((--ledger-[\w-]+)\)/g)].map((match) => match[1]!))];

  it("are read by theme-mcp-host.css", () => {
    expect(used.length).toBeGreaterThan(0);
  });

  it.each(["light", "dark"] as const)("hold tokens.json's %s value for each role theme-mcp-host.css reads", (palette) => {
    const brand = declaredValues(BRAND_CSS, palette === "light" ? HOST_SELECTOR : DARK_SELECTOR);
    const expected = ledger(palette);
    for (const name of used) expect(brand.get(name), name).toBe(expected.get(`--${name.slice("--ledger-".length)}`));
  });

  it("declare nothing theme-mcp-host.css does not read", () => {
    const declared = [...declaredValues(BRAND_CSS, HOST_SELECTOR).keys(), ...declaredValues(BRAND_CSS, DARK_SELECTOR).keys()].filter((name) => name.startsWith("--ledger-"));
    expect([...new Set(declared)].filter((name) => !used.includes(name))).toEqual([]);
  });
});
