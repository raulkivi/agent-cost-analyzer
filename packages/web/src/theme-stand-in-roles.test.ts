// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { declaredValues, parseRules } from "./test-support/css-rules";
import { STAND_IN_TO_ROLE } from "./test-support/stand-in-roles";

// Ledger v2 phase 5, step 4 follow-up (migration.md, "Stand-in roles"): the 32
// stand-in custom properties are gone and component rules read roles. Only
// --contrast-active-outline and --sim-wash-editor stay, as the extension's own.

const srcDir = path.dirname(fileURLToPath(import.meta.url));
const read = (file: string): string => readFileSync(file, "utf-8");
const themeCss = read(path.join(srcDir, "theme.css"));
const tokensCss = read(path.join(srcDir, "../../ui-kit/src/tokens/tokens.css"));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const file = path.join(dir, entry);
    if (statSync(file).isDirectory()) return entry === "test-support" ? [] : sourceFiles(file);
    return /\.(tsx?|css|html)$/.test(entry) && !/\.test\.tsx?$/.test(entry) ? [file] : [];
  });
}

describe("the removed stand-ins", () => {
  it("name 32 custom properties", () => {
    expect(Object.keys(STAND_IN_TO_ROLE)).toHaveLength(32);
  });

  it("appear nowhere in packages/web/src or packages/mcp-apps/src", () => {
    const roots = [srcDir, path.join(srcDir, "../../mcp-apps/src")];
    const hits: string[] = [];
    for (const file of roots.flatMap(sourceFiles)) {
      const text = read(file);
      for (const name of Object.keys(STAND_IN_TO_ROLE)) {
        if (new RegExp(`${name}(?![\\w-])`).test(text)) hits.push(`${path.relative(srcDir, file)} uses ${name}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("leave --contrast-active-outline and --sim-wash-editor as the webview's own", () => {
    const vscode = read(path.join(srcDir, "theme-vscode.css"));
    expect(vscode).toMatch(/--contrast-active-outline:/);
    expect(vscode).toMatch(/--sim-wash-editor:/);
  });
});

// The values each mode shows, as the stand-ins computed them before the roles
// existed. Keeping them means no visible change for these eleven roles.
type Four = [light: string, dark: string, paper: string, contrast: string];
const KEPT: Record<string, Four> = {
  "--color-listbox-ground": ["#ffffff", "#212730", "#ffffff", "#0f0f0f"],
  "--color-selection-ground": ["#2e7d32", "#2e7d32", "#2e7d32", "#5fe0cb"],
  "--color-surface-alternative": ["#dcdcde", "#323c4a", "#dde1e6", "#262626"],
  "--color-surface-excluded": ["#a9a9ac", "#4f5865", "#aab2bd", "#4d4d4d"],
  "--color-on-surface-excluded": ["#1d1f20", "#ebe7e4", "#1b2430", "#ffffff"],
  "--color-severity-critical": ["#7a1616", "#7a1616", "#7a1616", "#ff8fa6"],
  "--color-severity-high": ["#d03b3b", "#d03b3b", "#d03b3b", "#ff8a66"],
  "--color-severity-medium": ["#eba524", "#eba524", "#eba524", "#ffd166"],
  "--color-severity-low": ["#b5d9fd", "#b5d9fd", "#aebfd6", "#8cc4ff"],
  "--color-on-severity-strong": ["#ffffff", "#ffffff", "#ffffff", "#000000"],
  "--color-on-severity-pale": ["#1d1f20", "#1d1f20", "#1b2430", "#000000"],
};
const MODES = ["light", "dark", "paper", "contrast"] as const;

// Washes: the mode's text or accent color at the new alpha (old alpha in the comment).
const TEXT: Record<(typeof MODES)[number], string> = { light: "37, 47, 61", dark: "235, 231, 228", paper: "27, 36, 48", contrast: "255, 255, 255" };
const ACCENT: Record<(typeof MODES)[number], string> = { light: "91, 118, 152", dark: "106, 159, 204", paper: "75, 106, 148", contrast: "140, 196, 255" };
const WASHES: [role: string, base: Record<(typeof MODES)[number], string>, alpha: string][] = [
  ["--color-wash-hover", TEXT, "0.06"], // was 0.04, 0.05, 0.06 and 0.07
  ["--color-wash-pressed", TEXT, "0.14"], // was 0.14
  ["--color-wash-accent-hover", ACCENT, "0.1"], // was 0.10, 0.06 and 0.12
  ["--color-wash-accent-pressed", ACCENT, "0.18"], // was 0.18
  ["--color-selection-wash", ACCENT, "0.3"], // was 0.30
  ["--color-grid-major", TEXT, "0.04"], // was 0.04
  ["--color-grid-minor", TEXT, "0.02"], // was 0.02
];

describe.each(MODES)("the new roles in tokens.css, %s mode", (mode) => {
  const values = declaredValues(tokensCss, `html[data-color-mode="${mode}"]`);
  const index = MODES.indexOf(mode);

  it.each(Object.entries(KEPT))("%s keeps its stand-in's value", (role, four) => {
    expect(values.get(role)?.toLowerCase(), role).toBe(four[index]);
  });

  it.each(WASHES)("%s is the mode's color at the stated alpha", (role, base, alpha) => {
    expect(values.get(role), role).toBe(`rgba(${base[mode]}, ${alpha})`);
  });
});

// Each component rule that read a stand-in now reads its role.
describe("component rules in theme.css", () => {
  const rules = parseRules(themeCss);
  const value = (selector: string, property: string): string | undefined =>
    rules.filter((rule) => rule.selectors.includes(selector)).flatMap((rule) => rule.declarations).filter(([name]) => name === property).at(-1)?.[1];

  it.each([
    [".btn-secondary:hover", "background", "--color-wash-hover"],
    [".btn-secondary:active", "background", "--color-wash-pressed"],
    [".btn-ghost:hover", "background", "--color-wash-accent-hover"],
    [".btn-ghost:active", "background", "--color-wash-accent-pressed"],
    [".input:hover", "border-color", "--color-border-strong"],
    [".session-row:hover", "background", "--color-accent-tint"],
    [".table tbody tr:hover", "background", "--color-wash-hover"],
    [".hbar-row:hover", "background", "--color-wash-hover"],
    [".hbar-value", "color", "--color-text-muted"],
    [".savings-row-button:hover", "background", "--color-wash-hover"],
    [".stat-tile-value--alert", "color", "--color-danger-text"],
    [".listbox", "background", "--color-listbox-ground"],
    [".listbox-value--selected", "background", "--color-selection-ground"],
    [".listbox-value--alternative", "background", "--color-surface-alternative"],
    [".listbox-value--excluded", "background", "--color-surface-excluded"],
    [".listbox-value--excluded", "color", "--color-on-surface-excluded"],
    [".severity-tag--critical", "background", "--color-severity-critical"],
    [".severity-tag--critical", "color", "--color-on-severity-strong"],
    [".severity-tag--low", "background", "--color-severity-low"],
    [".severity-tag--low", "color", "--color-on-severity-pale"],
  ])("%s %s reads %s", (selector, property, role) => {
    expect(value(selector, property), `${selector} ${property}`).toContain(`var(${role})`);
  });
});
