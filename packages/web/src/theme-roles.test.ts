// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ADOPTED_ROLES } from "./test-support/stand-in-roles";

// Ledger v2 phase 5, step 3 (docs/plans/ledger-v2/design-system/migration.md):
// the generated tokens.css (roles, from tokens.json) is loaded before
// theme.css, and theme.css defines an old color name as `var(--role)`. Step 3
// aliased only the names that already agreed with their role in light and dark
// (no visible change). Step 4 aliases the rest, so the app's colors move to the
// Ledger values, and drops theme.css's own status and series declarations.
// Only the two cost-direction names stay literals (step 8). Step 12 removed the
// last five aliases for five roles of their own (HOST_ROLES below).
// computed-styles.spec.ts shows the change in a browser; this file pins the
// lists and the load order.

const srcDir = path.dirname(fileURLToPath(import.meta.url));
const read = (...parts: string[]): string => readFileSync(path.join(srcDir, ...parts), "utf-8");
const themeCss = read("theme.css");
const tokensCss = read("../../ui-kit/src/tokens/tokens.css");
const mainTsx = read("main.tsx");
// Paper and High contrast (step 5a) have no earlier value to keep, so their
// blocks use the roles directly; the rule below is about the light and dark
// aliases, which must not change what a var() fallback resolves to.
const NEW_MODE_BLOCKS = /html\[data-color-mode="(?:paper|contrast)"\](?:,\s*html\[data-color-mode="(?:paper|contrast)"\])?\s*\{[^}]*\}/g;

const MODES = ["light", "dark"] as const;
type Mode = (typeof MODES)[number];

interface Rule {
  selectors: string[];
  declarations: [string, string][];
}

function parseRules(css: string): Rule[] {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => {
    const declarations: [string, string][] = [];
    for (const declaration of match[2]!.split(";")) {
      const colon = declaration.indexOf(":");
      if (colon > 0) declarations.push([declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim()]);
    }
    return { selectors: match[1]!.split(",").map((selector) => selector.trim()), declarations };
  });
}

// Specificity of a selector that matches <html> in this color mode: :root is
// one class, html[data-color-mode...] a type and a class. undefined: no match.
function weight(selector: string, mode: Mode): number | undefined {
  if (selector === ":root") return 10;
  if (selector === "html[data-color-mode]" || selector === `html[data-color-mode="${mode}"]`) return 11;
  return undefined;
}

// The custom properties on <html> after the sheets load in this order: the
// higher specificity wins, and at equal specificity the later declaration.
function cascade(sheets: string[], mode: Mode): Map<string, string> {
  const winning = new Map<string, { value: string; weight: number }>();
  for (const sheet of sheets) {
    for (const rule of parseRules(sheet)) {
      const weights = rule.selectors.map((selector) => weight(selector, mode)).filter((one): one is number => one !== undefined);
      if (weights.length === 0) continue;
      const ruleWeight = Math.max(...weights);
      for (const [name, value] of rule.declarations) {
        if (!name.startsWith("--")) continue;
        const current = winning.get(name);
        if (!current || ruleWeight >= current.weight) winning.set(name, { value, weight: ruleWeight });
      }
    }
  }
  return new Map([...winning].map(([name, { value }]) => [name, value]));
}

function resolve(value: string, vars: Map<string, string>, depth = 0): string {
  if (depth > 8) throw new Error(`var() cycle in ${value}`);
  return value
    .replace(/var\((--[\w-]+)(?:,\s*([^()]*))?\)/g, (_match, name: string, fallback: string | undefined) => {
      const declared = vars.get(name);
      if (declared !== undefined) return resolve(declared, vars, depth + 1);
      if (fallback !== undefined) return fallback;
      throw new Error(`Undefined custom property ${name}`);
    })
    .toLowerCase();
}

// The names theme.css declares as literals in its color-mode blocks (not :root), per mode.
function modeBlockNames(mode: Mode): Set<string> {
  const names = new Set<string>();
  for (const rule of parseRules(themeCss)) {
    if (!rule.selectors.some((selector) => weight(selector, mode) === 11)) continue;
    // A var() is an alias, not a literal of its own.
    for (const [name, value] of rule.declarations) if (name.startsWith("--") && !value.startsWith("var(")) names.add(name);
  }
  return names;
}

const themeOnly = (mode: Mode) => cascade([themeCss], mode);
const tokensOnly = (mode: Mode) => cascade([tokensCss], mode);
const loaded = (mode: Mode) => cascade([tokensCss, themeCss], mode);

// Status and series names both stylesheets declare. Step 4 removes theme.css's
// own declarations from the mode blocks, so these take the tokens.css value;
// `was` is the value the app showed before. The :root Industry set keeps its
// own copy for the VS Code webview and the MCP Apps views.
const TAKEN_FROM_TOKENS: Record<Mode, [string, string][]> = {
  light: [
    ["--color-status-success", "#2f7fb0"],
    ["--color-status-error", "#d6453d"],
  ],
  dark: [
    ["--color-status-success", "#5d9fd6"],
    ["--color-status-error", "#e8704f"],
    ["--color-status-denied", "#9085e9"],
    ["--color-series-6", "#008300"],
  ],
};

describe("tokens.css in the standalone app", () => {
  it("is imported by main.tsx before theme.css, so theme.css wins every shared name", () => {
    const tokens = mainTsx.indexOf('import "@agent-cost-analyzer/ui-kit/tokens.css"');
    const theme = mainTsx.indexOf('import "./theme.css"');
    expect(tokens).toBeGreaterThanOrEqual(0);
    expect(theme).toBeGreaterThan(tokens);
  });

  describe.each(MODES)("%s mode", (mode) => {
    it("declares no status or series color of its own in the mode block: tokens.css supplies it", () => {
      const own = modeBlockNames(mode);
      for (const [name] of TAKEN_FROM_TOKENS[mode]) expect(own.has(name), `${name} in ${mode}`).toBe(false);
      for (const [name, was] of TAKEN_FROM_TOKENS[mode]) {
        expect(resolve(loaded(mode).get(name)!, loaded(mode)), `${name} in ${mode}`).toBe(resolve(tokensOnly(mode).get(name)!, tokensOnly(mode)));
        expect(resolve(tokensOnly(mode).get(name)!, tokensOnly(mode)), `${name} changed in ${mode}`).not.toBe(was);
      }
    });

    it("takes the Ledger value for each moved status color", () => {
      const NOW: Record<Mode, Record<string, string>> = {
        light: { "--color-status-success": "#0f6b5f", "--color-status-error": "#c93a52" },
        dark: { "--color-status-success": "#4fc4b0", "--color-status-error": "#f0708a", "--color-status-denied": "#a78bfa", "--color-series-6": "#2f9a2f" },
      };
      for (const [name, value] of Object.entries(NOW[mode])) expect(resolve(loaded(mode).get(name)!, loaded(mode)), `${name} in ${mode}`).toBe(value);
    });

    it("leaves every custom property theme.css declares at its own value", () => {
      const after = loaded(mode);
      const fromTokens = new Set(TAKEN_FROM_TOKENS[mode].map(([name]) => name));
      const before = themeOnly(mode);
      for (const [name, value] of themeOnly(mode)) {
        if (fromTokens.has(name)) continue;
        const expected = value.includes("var(") ? resolve(value, before) : value;
        expect(resolve(after.get(name)!, after), `${name} in ${mode}`).toBe(expected.toLowerCase());
      }
    });
  });
});

// Step 12: five roles replace the last old ramp names. In the standalone app
// each is its parent role in tokens.css, so every color stays what the old name
// showed (pinned here as literals, per mode); only the host adapters differ
// (theme-vscode-adapter.test.ts, theme-mcp-host-adapter.test.ts).
const HOST_ROLES: [role: string, parent: string, values: Record<"light" | "dark" | "paper" | "contrast", string>][] = [
  ["--color-border-hairline", "--color-border", { light: "#cfc8c2", dark: "#323b47", paper: "#d9dde3", contrast: "#8c8c8c" }],
  ["--color-border-frame", "--color-border-strong", { light: "#7d766f", dark: "#7d8590", paper: "#767f8c", contrast: "#ffffff" }],
  ["--color-surface-detail", "--color-surface-sunken", { light: "#e2ddd9", dark: "#10161e", paper: "#e9ecf0", contrast: "#000000" }],
  ["--color-surface-selected", "--color-accent-tint", { light: "#dde3ea", dark: "#243246", paper: "#dfe7f1", contrast: "#12304d" }],
  ["--color-accent-ink", "--color-accent-fill-hover", { light: "#34445a", dark: "#8ab4da", paper: "#324a6b", contrast: "#b5d9ff" }],
];

// Step 9 (Density) adopts the four size tokens in theme.css's density rules: a
// Dense page takes the same 28px from the token that the rule had before.
const ADOPTED_BY_DENSITY = ["--size-row", "--size-row-comfortable", "--size-control", "--size-control-comfortable"];
// Step 7, group "data" (DataTable, StatTile, Banner, AllowanceMeter,
// PayloadView): the component section reads these roles directly. Names the
// alias rule does not cover and that no stand-in replaces.
const ADOPTED_BY_DATA_COMPONENTS = [
  "--color-accent-text", "--color-accent-tint", "--color-border", "--color-border-strong",
  "--color-danger-text", "--color-danger-tint", "--color-focus", "--color-json-key", "--color-json-literal", "--color-json-punct",
  "--color-surface-sunken", "--size-icon", "--space-1", "--space-2", "--space-4", "--space-6", "--space-8",
];
// Step 10, Dialog: the overlay ground and its shadow (the scrim is in ADOPTED_ROLES).
const ADOPTED_BY_DIALOG = ["--color-surface-overlay", "--shadow-overlay"];
// Step 10, Drawer: the width token (the scrim, the strong edge and the hairline are listed elsewhere).
const ADOPTED_BY_DRAWER = ["--size-drawer"];
// Step 10 (empty, loading and error states): the dashed frame's padding and the
// help line's measure.
const ADOPTED_BY_ASYNC_STATES = ["--space-12", "--space-16", "--size-measure"];
// Step 10, AppHeader: the brand glyph's square (the bars use --color-on-accent,
// adopted by the controls) the header's 8px, 16px and 24px spacing, and the server warning's tint.
const ADOPTED_BY_APP_HEADER = ["--color-accent-fill", "--space-4", "--space-8", "--space-12", "--color-danger-tint"];
// Step 10, TimelineScrubber: the strip's height and an unknown turn's hatch
// (the accent, accent fill, focus and strong edge are listed elsewhere).
const ADOPTED_BY_SCRUBBER = ["--size-scrubber", "--color-cost-unknown"];
const ADOPTED = [...ADOPTED_BY_APP_HEADER, ...ADOPTED_BY_DENSITY, ...ADOPTED_BY_DATA_COMPONENTS, ...ADOPTED_BY_DIALOG, ...ADOPTED_BY_DRAWER, ...ADOPTED_BY_ASYNC_STATES, ...ADOPTED_BY_SCRUBBER];

// Step 7 (components, controls group): the Button, FormControls, SegmentedControl,
// Tabs and Tag rules name roles directly. Every host adapter maps every role
// (step 5, theme-*-adapter.test.ts), so the webview and the MCP views resolve
// them too.
const ADOPTED_BY_CONTROLS = [
  "--color-accent-fill-active",
  "--color-accent-fill-hover",
  "--color-accent-tint",
  "--color-border",
  "--color-border-strong",
  "--color-danger-text",
  "--color-focus",
  "--color-on-accent",
  "--color-rust-tint",
  "--color-surface-sunken",
  "--radius-full",
  "--radius-none",
  "--size-dot",
  "--size-icon",
  "--size-target-min",
];
// Step 10, charts (ChartTooltip, BarChart, CostOverTime): the tooltip, the frame
// lines, the bands and the bars read these roles directly.
const ADOPTED_BY_CHARTS = [
  "--color-surface-overlay", "--shadow-overlay", "--size-bar", "--radius-md",
  "--color-border", "--color-border-strong", "--color-accent-tint", "--color-focus", "--space-2", "--space-3", "--space-4", "--space-6",
];
const isAdopted = (name: string): boolean => ADOPTED.includes(name) || ADOPTED_BY_CHARTS.includes(name) || ADOPTED_BY_CONTROLS.includes(name) || ADOPTED_ROLES.includes(name);
// Step 8: the waterfall and the invalid-field borders read these roles directly.
// theme-vscode.css and theme-mcp-host.css define them on every host, so they
// resolve without tokens.css.
// Step 12: so do the five host-split roles (HOST_ROLES), which the components
// read directly.
const DEFINED_BY_ADAPTERS = ["--color-cost-up", "--color-cost-down", "--color-danger-text", ...HOST_ROLES.map(([role]) => role)];

describe.each(["light", "dark", "paper", "contrast"] as const)("host-split roles, %s mode", (mode) => {
  const vars = (): Map<string, string> => {
    const winning = new Map<string, string>();
    for (const sheet of [tokensCss, themeCss]) {
      for (const rule of parseRules(sheet)) {
        if (!rule.selectors.some((selector) => selector === `html[data-color-mode="${mode}"]`)) continue;
        for (const [name, value] of rule.declarations) if (name.startsWith("--")) winning.set(name, value);
      }
    }
    return winning;
  };

  it.each(HOST_ROLES)("%s follows %s and shows the value the old name had", (role, parent, values) => {
    const loadedVars = vars();
    expect(resolve(`var(${role})`, loadedVars), role).toBe(values[mode]);
    expect(resolve(`var(${parent})`, loadedVars), parent).toBe(values[mode]);
  });
});

describe("theme.css after step 12", () => {
  it("declares no role alias block: the roles come from tokens.css and the adapters", () => {
    expect(themeCss).not.toMatch(/Role aliases/);
    const alias = parseRules(themeCss).filter((rule) => rule.declarations.some(([name, value]) => name.startsWith("--color-") && /^var\(--color-[\w-]+\)$/.test(value) && rule.selectors.some((selector) => selector.startsWith('html[data-color-mode="') && !selector.includes(" "))));
    expect(alias.flatMap((rule) => rule.declarations.map(([name]) => name))).toEqual([]);
  });

  it("uses a role that tokens.css alone defines only when it is adopted (a section list above)", () => {
    const own = new Set([...themeOnly("light").keys(), ...themeOnly("dark").keys()]);
    const roleOnly = new Set([...tokensOnly("light").keys(), ...tokensOnly("dark").keys()].filter((name) => !own.has(name) && !DEFINED_BY_ADAPTERS.includes(name)));
    const rest = themeCss.replace(NEW_MODE_BLOCKS, "");
    const used = [...rest.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]!).filter((name) => roleOnly.has(name) && !isAdopted(name));
    expect(used).toEqual([]);
  });
});

describe("names only tokens.css defines", () => {
  // A var(--name, fallback) that today always takes its fallback would start
  // taking the role's value once tokens.css defines the name. Nothing may use
  // such a name yet; step 4 and later steps lift this as they adopt roles.
  // Only web loads tokens.css (the VS Code webview is its bundle); mcp-apps
  // and the extension do not, so a host variable of the same name there, such
  // as the MCP host's --font-sans, is not affected.
  const SOURCE_ROOTS = [srcDir];

  // lib/prompt-categories.ts carries the --color-prompt-* names as data and
  // applies none of them, so no computed style changes. This exemption ends
  // when step 15 wires the colors into components, which is a visible change.
  const DATA_ONLY: Record<string, string[]> = {
    "lib/prompt-categories.ts": [
      "--color-prompt-identity",
      "--color-prompt-work",
      "--color-prompt-tools",
      "--color-prompt-style",
      "--color-prompt-yours",
      "--color-prompt-skills",
      "--color-prompt-memory",
      "--color-prompt-agents",
      "--color-prompt-workspace",
      "--color-prompt-other",
    ],
  };

  // theme-vscode.css is the webview's adapter (step 5): it defines every role
  // on the body theme classes and reads them only from its own definitions,
  // which theme-vscode-adapter.test.ts checks.
  const ADAPTERS = new Set(["theme-vscode.css"]);

  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
      const file = path.join(dir, entry);
      if (statSync(file).isDirectory()) return sourceFiles(file);
      return /\.(tsx?|css|html)$/.test(entry) && !/\.test\.tsx?$/.test(entry) ? [file] : [];
    });
  }

  it("are used by no stylesheet or component unless adopted", () => {
    const own = new Set([...themeOnly("light").keys(), ...themeOnly("dark").keys()]);
    const roleOnly = [...new Set([...tokensOnly("light").keys(), ...tokensOnly("dark").keys()])].filter((name) => !own.has(name) && !DEFINED_BY_ADAPTERS.includes(name));
    expect(roleOnly.length).toBeGreaterThan(30);
    const hits: string[] = [];
    for (const root of SOURCE_ROOTS) {
      for (const file of sourceFiles(root)) {
        if (ADAPTERS.has(path.relative(srcDir, file))) continue;
        const text = readFileSync(file, "utf-8").replace(NEW_MODE_BLOCKS, "");
        const exempt = DATA_ONLY[path.relative(srcDir, file).split(path.sep).join("/")] ?? [];
        for (const name of roleOnly) {
          if (exempt.includes(name) || ADOPTED_ROLES.includes(name)) continue;
          if (path.basename(file) === "theme.css" && isAdopted(name)) continue;
          if (path.basename(file) === "turn-payload-pretty.ts" && name.startsWith("--color-json-")) continue;
          if (new RegExp(`${name}(?![\\w-])`).test(text)) hits.push(`${path.relative(srcDir, file)} uses ${name}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
