// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Ledger v2 phase 5, step 3 (docs/plans/ledger-v2/design-system/migration.md):
// the generated tokens.css (roles, from tokens.json) is loaded before
// theme.css, and theme.css defines an old color name as `var(--role)` only
// where the two agree in every color mode the app has today, light and dark.
// Everything else stays a literal until step 4, because aliasing it would
// change what a user sees. computed-styles.spec.ts proves the same in a
// browser; this file pins the lists and the load order.

const srcDir = path.dirname(fileURLToPath(import.meta.url));
const read = (...parts: string[]): string => readFileSync(path.join(srcDir, ...parts), "utf-8");
const themeCss = read("theme.css");
const tokensCss = read("../../ui-kit/src/tokens/tokens.css");
const mainTsx = read("main.tsx");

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

const themeOnly = (mode: Mode) => cascade([themeCss], mode);
const tokensOnly = (mode: Mode) => cascade([tokensCss], mode);
const loaded = (mode: Mode) => cascade([tokensCss, themeCss], mode);

// What theme.css declared for each old name before this step, per mode, and
// the role it is meant to be an alias of (migration.md, step 3). Pinned as
// literals because an aliased name no longer carries its old value.
interface Pair {
  old: string;
  role: string;
  was: Record<Mode, string>;
}
const pair = (old: string, role: string, light: string, dark: string): Pair => ({ old, role, was: { light, dark } });

// Equal to the role in light and in dark: aliased.
const ALIASED: Pair[] = [
  pair("--color-neutral-700", "--color-text-muted", "#5c5752", "#9fa4ab"),
  pair("--color-accent-100", "--color-accent-tint", "#dde3ea", "#243246"),
  pair("--color-accent-600", "--color-accent", "#5b7698", "#6a9fcc"),
  pair("--color-accent-2-100", "--color-rust-tint", "#f0ddd5", "#3a2a27"),
];

// Differ from the role in at least one mode: kept as literals, and listed in
// migration.md under step 4 as visible changes that need the owner's look.
const DIFFERING: Pair[] = [
  pair("--color-accent-2", "--color-rust", "#b86b52", "#e8704f"),
  pair("--color-accent-2-600", "--color-rust-text", "#9b5641", "#ec8a6e"),
  pair("--color-control-border", "--color-border-strong", "#7d766f", "#6b737e"),
  pair("--color-neutral-100", "--color-surface-sunken", "#e2ddd9", "#252f3d"),
  pair("--color-accent-700", "--color-accent-text", "#4b607c", "#8ab4da"),
  pair("--color-accent-800", "--color-accent-fill-hover", "#34445a", "#b3cde6"),
  pair("--color-accent-900", "--color-accent-fill-active", "#26313f", "#d4e3f1"),
  pair("--color-divider", "--color-border", "color-mix(in srgb, #8b847d 40%, transparent)", "color-mix(in srgb, #495059 50%, transparent)"),
  pair("--color-diverging-increase", "--color-cost-up", "#e34948", "#e34948"),
  pair("--color-diverging-decrease", "--color-cost-down", "#1c5cab", "#3987e5"),
];

// Names both stylesheets declare with different values in a mode. theme.css
// is loaded last and wins, so each keeps today's value in the app.
const SAME_NAME_DIFFERENCES: Record<Mode, string[]> = {
  light: ["--color-status-error", "--color-status-success", "--font-mono", "--radius-md", "--radius-sm"],
  dark: ["--color-series-6", "--color-status-denied", "--color-status-error", "--color-status-success", "--font-mono", "--radius-md", "--radius-sm"],
};

describe("tokens.css in the standalone app", () => {
  it("is imported by main.tsx before theme.css, so theme.css wins every shared name", () => {
    const tokens = mainTsx.indexOf('import "@agent-cost-analyzer/ui-kit/tokens.css"');
    const theme = mainTsx.indexOf('import "./theme.css"');
    expect(tokens).toBeGreaterThanOrEqual(0);
    expect(theme).toBeGreaterThan(tokens);
  });

  describe.each(MODES)("%s mode", (mode) => {
    it("pins the names the two stylesheets declare with different values", () => {
      const theirs = themeOnly(mode);
      const ours = tokensOnly(mode);
      const differing = [...ours.keys()]
        .filter((name) => theirs.has(name) && resolve(theirs.get(name)!, theirs) !== resolve(ours.get(name)!, ours))
        .sort();
      expect(differing).toEqual(SAME_NAME_DIFFERENCES[mode]);
    });

    it("leaves every custom property theme.css declares at its own value", () => {
      const after = loaded(mode);
      const aliased = new Map(ALIASED.map((one) => [one.old, one.was[mode]]));
      for (const [name, value] of themeOnly(mode)) {
        const expected = aliased.get(name) ?? (value.includes("var(") ? resolve(value, themeOnly(mode)) : value);
        expect(resolve(after.get(name)!, after), `${name} in ${mode}`).toBe(expected.toLowerCase());
      }
    });
  });
});

describe.each(MODES)("role aliases, %s mode", (mode) => {
  it.each(ALIASED.map((one) => [one.old, one] as const))("%s equals its role's value from tokens.json", (_old, one) => {
    const roles = tokensOnly(mode);
    expect(resolve(`var(${one.role})`, roles), one.role).toBe(one.was[mode].toLowerCase());
  });

  it.each(DIFFERING.map((one) => [one.old, one] as const))("%s differs from its role, so it stays a literal", (_old, one) => {
    const roles = tokensOnly(mode);
    const both = MODES.map((other) => resolve(`var(${one.role})`, tokensOnly(other)) === one.was[other].toLowerCase());
    expect(both.every(Boolean), `${one.old} equals ${one.role} in every mode`).toBe(false);
    expect(resolve(`var(${one.role})`, roles)).toEqual(expect.any(String));
    expect(themeOnly(mode).get(one.old), one.old).toBe(one.was[mode]);
  });
});

describe("the alias rule in theme.css", () => {
  const BOTH = ['html[data-color-mode="light"]', 'html[data-color-mode="dark"]'];
  const aliasRule = parseRules(themeCss).find((rule) => rule.selectors.length === 2 && rule.selectors.every((selector, index) => selector === BOTH[index]));

  it("is one rule for both modes", () => {
    expect(aliasRule?.selectors).toEqual(BOTH);
  });

  it("declares exactly the aliased old names, each as var(--role)", () => {
    expect(aliasRule?.declarations).toEqual(ALIASED.map((one) => [one.old, `var(${one.role})`]));
  });

  it("is the only place theme.css uses a role that tokens.css alone defines", () => {
    const own = new Set([...themeOnly("light").keys(), ...themeOnly("dark").keys()]);
    const roleOnly = new Set([...tokensOnly("light").keys(), ...tokensOnly("dark").keys()].filter((name) => !own.has(name)));
    const aliasBlock = /\/\* Role aliases[\s\S]*?\*\/\s*html\[data-color-mode="light"\],\s*html\[data-color-mode="dark"\]\s*\{[^}]*\}/;
    expect(themeCss).toMatch(aliasBlock);
    const rest = themeCss.replace(aliasBlock, "");
    const used = [...rest.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]!).filter((name) => roleOnly.has(name));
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

  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
      const file = path.join(dir, entry);
      if (statSync(file).isDirectory()) return sourceFiles(file);
      return /\.(tsx?|css|html)$/.test(entry) && !/\.test\.tsx?$/.test(entry) ? [file] : [];
    });
  }

  it("are used by no stylesheet or component outside the alias rule", () => {
    const own = new Set([...themeOnly("light").keys(), ...themeOnly("dark").keys()]);
    const roleOnly = [...new Set([...tokensOnly("light").keys(), ...tokensOnly("dark").keys()])].filter((name) => !own.has(name));
    expect(roleOnly.length).toBeGreaterThan(30);
    const aliasBlock = /\/\* Role aliases[\s\S]*?\*\/\s*html\[data-color-mode="light"\],\s*html\[data-color-mode="dark"\]\s*\{[^}]*\}/;
    const hits: string[] = [];
    for (const root of SOURCE_ROOTS) {
      for (const file of sourceFiles(root)) {
        const text = readFileSync(file, "utf-8").replace(aliasBlock, "");
        const exempt = DATA_ONLY[path.relative(srcDir, file).split(path.sep).join("/")] ?? [];
        for (const name of roleOnly) {
          if (exempt.includes(name)) continue;
          if (new RegExp(`${name}(?![\\w-])`).test(text)) hits.push(`${path.relative(srcDir, file)} uses ${name}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
