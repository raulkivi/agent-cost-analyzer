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
// Only the two cost-direction names stay literals (step 8).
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

// What theme.css declared for each old name before step 3 (`was`), what the
// name is meant to be an alias of, and the role's value it follows now
// (`now`, migration.md steps 3 and 4). Pinned as literals because an aliased
// name no longer carries a value of its own.
interface Pair {
  old: string;
  role: string;
  was: Record<Mode, string>;
  now: Record<Mode, string>;
}
const pair = (old: string, role: string, light: string, dark: string, now: [string, string] = [light, dark]): Pair => ({
  old,
  role,
  was: { light, dark },
  now: { light: now[0], dark: now[1] },
});

// Equal to the role in light and in dark already: aliased in step 3, no change.
const UNCHANGED_ALIASES: Pair[] = [
  pair("--color-neutral-700", "--color-text-muted", "#5c5752", "#9fa4ab"),
  pair("--color-accent-100", "--color-accent-tint", "#dde3ea", "#243246"),
  pair("--color-accent-600", "--color-accent", "#5b7698", "#6a9fcc"),
  pair("--color-accent-2-100", "--color-rust-tint", "#f0ddd5", "#3a2a27"),
];

// Differed from the role in at least one mode: aliased in step 4, so the app's
// colors move to the Ledger value (the owner approved the before/after
// screenshots). The divider was a mix with transparency and is now the flat
// border role.
const MOVED_ALIASES: Pair[] = [
  pair("--color-accent-2", "--color-rust", "#b86b52", "#e8704f", ["#b86b52", "#dc6443"]),
  pair("--color-accent-2-600", "--color-rust-text", "#9b5641", "#ec8a6e", ["#8f4f3b", "#ec8a6e"]),
  pair("--color-control-border", "--color-border-strong", "#7d766f", "#6b737e", ["#7d766f", "#7d8590"]),
  pair("--color-neutral-100", "--color-surface-sunken", "#e2ddd9", "#252f3d", ["#e2ddd9", "#10161e"]),
  pair("--color-accent-700", "--color-accent-text", "#4b607c", "#8ab4da", ["#4b607c", "#7aaad4"]),
  pair("--color-accent-800", "--color-accent-fill-hover", "#34445a", "#b3cde6", ["#34445a", "#8ab4da"]),
  pair("--color-accent-900", "--color-accent-fill-active", "#26313f", "#d4e3f1", ["#26313f", "#b3cde6"]),
  pair(
    "--color-divider",
    "--color-border",
    "color-mix(in srgb, #8b847d 40%, transparent)",
    "color-mix(in srgb, #495059 50%, transparent)",
    ["#cfc8c2", "#323b47"],
  ),
];

const ALIASED: Pair[] = [...UNCHANGED_ALIASES, ...MOVED_ALIASES];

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
      const aliased = new Map(ALIASED.map((one) => [one.old, one.now[mode]]));
      const fromTokens = new Set(TAKEN_FROM_TOKENS[mode].map(([name]) => name));
      // A stand-in that reads an aliased name (a wash of --color-accent-100) is
      // expected at that name's moved value, since the alias has no value of its own here.
      const before = new Map([...themeOnly(mode), ...aliased]);
      for (const [name, value] of themeOnly(mode)) {
        if (fromTokens.has(name)) continue;
        const expected = aliased.get(name) ?? (value.includes("var(") ? resolve(value, before) : value);
        expect(resolve(after.get(name)!, after), `${name} in ${mode}`).toBe(expected.toLowerCase());
      }
    });
  });
});

describe.each(MODES)("role aliases, %s mode", (mode) => {
  it.each(UNCHANGED_ALIASES.map((one) => [one.old, one] as const))("%s equals its role's value from tokens.json and kept its value", (_old, one) => {
    expect(resolve(`var(${one.role})`, tokensOnly(mode)), one.role).toBe(one.was[mode].toLowerCase());
  });

  it.each(MOVED_ALIASES.map((one) => [one.old, one] as const))("%s now follows its role and shows the Ledger value", (_old, one) => {
    expect(resolve(`var(${one.role})`, tokensOnly(mode)), one.role).toBe(one.now[mode].toLowerCase());
    expect(resolve(loaded(mode).get(one.old)!, loaded(mode)), one.old).toBe(one.now[mode].toLowerCase());
    expect(modeBlockNames(mode).has(one.old), `${one.old} keeps no literal in the ${mode} block`).toBe(false);
  });

});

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
const DEFINED_BY_ADAPTERS = ["--color-cost-up", "--color-cost-down", "--color-danger-text"];

// Step 5a: the same aliases in Paper and High contrast, where they have no
// older value to keep, so each simply follows its role in tokens.css.
describe.each(["paper", "contrast"] as const)("role aliases, %s mode", (mode) => {
  const roleValues = (): Map<string, string> => {
    const winning = new Map<string, string>();
    for (const sheet of [tokensCss, themeCss]) {
      for (const rule of parseRules(sheet)) {
        if (!rule.selectors.some((selector) => selector === `html[data-color-mode="${mode}"]`)) continue;
        for (const [name, value] of rule.declarations) if (name.startsWith("--")) winning.set(name, value);
      }
    }
    return winning;
  };

  it.each(ALIASED.map((one) => [one.old, one] as const))("%s follows %s", (_old, one) => {
    const vars = roleValues();
    expect(vars.get(one.old), one.old).toBe(`var(${one.role})`);
    expect(resolve(`var(${one.old})`, vars), one.old).toBe(resolve(`var(${one.role})`, vars));
  });
});

describe("the alias rule in theme.css", () => {
  // Step 5a adds Paper and High contrast to the same rule.
  const BOTH = ['html[data-color-mode="light"]', 'html[data-color-mode="dark"]', 'html[data-color-mode="paper"]', 'html[data-color-mode="contrast"]'];
  const aliasRule = parseRules(themeCss).find((rule) => rule.selectors.length === BOTH.length && rule.selectors.every((selector, index) => selector === BOTH[index]));

  it("is one rule for all four modes", () => {
    expect(aliasRule?.selectors).toEqual(BOTH);
  });

  it("declares exactly the aliased old names, each as var(--role)", () => {
    expect(aliasRule?.declarations).toEqual(ALIASED.map((one) => [one.old, `var(${one.role})`]));
  });

  it("is the only place theme.css uses a role that tokens.css alone defines", () => {
    const own = new Set([...themeOnly("light").keys(), ...themeOnly("dark").keys()]);
    const roleOnly = new Set([...tokensOnly("light").keys(), ...tokensOnly("dark").keys()].filter((name) => !own.has(name) && !DEFINED_BY_ADAPTERS.includes(name)));
    const aliasBlock = /\/\* Role aliases[\s\S]*?\*\/\s*html\[data-color-mode="light"\],\s*html\[data-color-mode="dark"\],\s*html\[data-color-mode="paper"\],\s*html\[data-color-mode="contrast"\]\s*\{[^}]*\}/;
    expect(themeCss).toMatch(aliasBlock);
    const rest = themeCss.replace(aliasBlock, "").replace(NEW_MODE_BLOCKS, "");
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

  it("are used by no stylesheet or component outside the alias rule", () => {
    const own = new Set([...themeOnly("light").keys(), ...themeOnly("dark").keys()]);
    const roleOnly = [...new Set([...tokensOnly("light").keys(), ...tokensOnly("dark").keys()])].filter((name) => !own.has(name) && !DEFINED_BY_ADAPTERS.includes(name));
    expect(roleOnly.length).toBeGreaterThan(30);
    const aliasBlock = /\/\* Role aliases[\s\S]*?\*\/\s*html\[data-color-mode="light"\],\s*html\[data-color-mode="dark"\],\s*html\[data-color-mode="paper"\],\s*html\[data-color-mode="contrast"\]\s*\{[^}]*\}/;
    const hits: string[] = [];
    for (const root of SOURCE_ROOTS) {
      for (const file of sourceFiles(root)) {
        if (ADAPTERS.has(path.relative(srcDir, file))) continue;
        const text = readFileSync(file, "utf-8").replace(aliasBlock, "").replace(NEW_MODE_BLOCKS, "");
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
