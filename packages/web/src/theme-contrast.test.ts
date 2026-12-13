// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrastRatio, resolveCssColor, type Rgb } from "./lib/contrast.js";
import { PATTERN_HATCH } from "./charts/chart-parts.js";
import { PAYLOAD_TOKEN_COLORS } from "./lib/turn-payload-pretty.js";

// Text contrast of the theme's own colour pairs (vscode-extension.md §3.5:
// at least 4.5:1). jsdom computes no colours, so axe's color-contrast rule
// can't run in the component tests; this checks the stylesheets instead,
// for the standalone app (theme.css, its Industry :root and the ledger's
// light and dark color modes, https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/dense-ledger-ui.md L1), for a webview whose
// theme defines none of the --vscode-* variables (theme-vscode.css's
// fallbacks), and for VS Code's own default themes (Dark Modern, Light
// Modern, High Contrast): step 10.11 found text that only failed with a
// real theme's colours.

const srcDir = path.dirname(fileURLToPath(import.meta.url));
const AA_TEXT = 4.5;

interface Rule {
  selectors: string[];
  declarations: Map<string, string>;
}

// Flat rules only, like theme-vscode.test.ts; the inner rules of an
// @media block come out with the at-rule glued to their first selector,
// which no lookup below asks for.
function parseRules(css: string): Rule[] {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => {
    const declarations = new Map<string, string>();
    for (const declaration of match[2]!.split(";")) {
      const colon = declaration.indexOf(":");
      if (colon > 0) declarations.set(declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim());
    }
    return { selectors: match[1]!.split(",").map((selector) => selector.trim()), declarations };
  });
}

const standaloneRules = parseRules(readFileSync(path.join(srcDir, "theme.css"), "utf-8"));
const vscodeRules = parseRules(readFileSync(path.join(srcDir, "theme-vscode.css"), "utf-8"));
// The app loads the generated roles before theme.css (main.tsx), so a role
// that theme.css aliases an old name to resolves here too.
const roleRules = parseRules(readFileSync(path.join(srcDir, "../../ui-kit/src/tokens/tokens.css"), "utf-8"));

type Theme =
  | "standalone"
  | "standalone-light"
  | "standalone-dark"
  | "standalone-paper"
  | "standalone-contrast"
  | "vscode-fallback"
  | "vscode-dark-modern"
  | "vscode-light-modern"
  | "vscode-high-contrast";

// The ledger's colour modes: theme.css rules under html[data-color-mode],
// which only the standalone app sets (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/dense-ledger-ui.md D1).
// Paper and High contrast joined in Ledger v2 phase 5 step 5a.
const COLOR_MODES: Partial<Record<Theme, "light" | "dark" | "paper" | "contrast">> = {
  "standalone-light": "light",
  "standalone-dark": "dark",
  "standalone-paper": "paper",
  "standalone-contrast": "contrast",
};
const LEDGER_THEMES = ["standalone-light", "standalone-dark", "standalone-paper", "standalone-contrast"] as const;

function colorModeScope(theme: Theme): string | undefined {
  const mode = COLOR_MODES[theme];
  return mode ? `html[data-color-mode="${mode}"]` : undefined;
}

// The --vscode-* variables VS Code's default themes give a webview (the
// ones theme-vscode.css reads; the extension's UI check uses the same).
const VSCODE_THEME_VARS: Partial<Record<Theme, { bodyClass: string; vars: Record<string, string> }>> = {
  "vscode-dark-modern": {
    bodyClass: "vscode-dark",
    vars: {
      "--vscode-editor-background": "#1f1f1f",
      "--vscode-editor-foreground": "#cccccc",
      "--vscode-input-background": "#313131",
      "--vscode-input-border": "#3c3c3c",
      "--vscode-input-foreground": "#cccccc",
      "--vscode-panel-border": "#2b2b2b",
      "--vscode-button-background": "#0078d4",
      "--vscode-button-foreground": "#ffffff",
      "--vscode-button-hoverBackground": "#026ec1",
      "--vscode-descriptionForeground": "#9d9d9d",
      "--vscode-textLink-foreground": "#4daafc",
      "--vscode-focusBorder": "#0078d4",
      "--vscode-list-activeSelectionBackground": "#04395e",
      "--vscode-list-activeSelectionForeground": "#ffffff",
      "--vscode-errorForeground": "#f85149",
    },
  },
  "vscode-light-modern": {
    bodyClass: "vscode-light",
    vars: {
      "--vscode-editor-background": "#ffffff",
      "--vscode-editor-foreground": "#3b3b3b",
      "--vscode-input-background": "#ffffff",
      "--vscode-input-border": "#cecece",
      "--vscode-input-foreground": "#3b3b3b",
      "--vscode-panel-border": "#e5e5e5",
      "--vscode-button-background": "#005fb8",
      "--vscode-button-foreground": "#ffffff",
      "--vscode-button-hoverBackground": "#0258a8",
      "--vscode-descriptionForeground": "#3b3b3b",
      "--vscode-textLink-foreground": "#005fb8",
      "--vscode-focusBorder": "#005fb8",
      "--vscode-list-activeSelectionBackground": "#e8e8e8",
      "--vscode-list-activeSelectionForeground": "#000000",
      "--vscode-errorForeground": "#f85149",
    },
  },
  "vscode-high-contrast": {
    bodyClass: "vscode-high-contrast",
    vars: {
      "--vscode-editor-background": "#000000",
      "--vscode-editor-foreground": "#ffffff",
      "--vscode-input-background": "#000000",
      "--vscode-input-border": "#6fc3df",
      "--vscode-input-foreground": "#ffffff",
      "--vscode-panel-border": "#6fc3df",
      "--vscode-contrastBorder": "#6fc3df",
      "--vscode-button-background": "#000000",
      "--vscode-button-foreground": "#ffffff",
      "--vscode-descriptionForeground": "#ffffff",
      "--vscode-textLink-foreground": "#21a6ff",
      "--vscode-focusBorder": "#f38518",
      "--vscode-list-activeSelectionBackground": "#000000",
      "--vscode-list-activeSelectionForeground": "#ffffff",
      "--vscode-errorForeground": "#f48771",
    },
  },
};

function bodyClassOf(theme: Theme): string | undefined {
  if (theme.startsWith("standalone")) return undefined;
  // The fallback has no --vscode-* values, so its ground is the light :root: pair it with the light roles.
  return VSCODE_THEME_VARS[theme]?.bodyClass ?? "vscode-light";
}

// The last declaration of `property` for `selector`; in a webview,
// theme-vscode.css's `body.vscode-dark <selector>` rule wins, and in a
// colour mode theme.css's `html[data-color-mode="…"] <selector>` or
// `html[data-color-mode] <selector>` rule. Both forms have the same
// specificity, so the later one in source order wins.
function declared(theme: Theme, selector: string, property: string): string | undefined {
  const lookup = (rules: Rule[], ...wanted: string[]) =>
    rules
      .filter((rule) => wanted.some((one) => rule.selectors.includes(one)) && rule.declarations.has(property))
      .at(-1)
      ?.declarations.get(property);
  const base = lookup(standaloneRules, selector);
  const scope = colorModeScope(theme);
  if (scope) return lookup(standaloneRules, `${scope} ${selector}`, `html[data-color-mode] ${selector}`) ?? base;
  const bodyClass = bodyClassOf(theme);
  return bodyClass ? (lookup(vscodeRules, `body.${bodyClass} ${selector}`) ?? base) : base;
}

function tokens(theme: Theme): Record<string, string> {
  const root = Object.fromEntries(standaloneRules.find((rule) => rule.selectors.includes(":root"))!.declarations);
  const scope = colorModeScope(theme);
  if (scope) {
    const mode = [...roleRules, ...standaloneRules].filter((rule) => rule.selectors.includes(scope)).flatMap((rule) => [...rule.declarations]);
    return { ...root, ...Object.fromEntries(mode) };
  }
  const bodyClass = bodyClassOf(theme);
  // No mode and no editor class: main.tsx still loads tokens.css, whose roles
  // sit under a mode, so the light ones stand in for the bare :root.
  if (!bodyClass) return { ...Object.fromEntries(roleRules.filter((rule) => rule.selectors.includes('html[data-color-mode="light"]')).flatMap((rule) => [...rule.declarations])), ...root };
  // Every rule on the bare body class, in source order: the shared token
  // rule first, then per-theme ones such as the series steps (§11.7).
  const body = vscodeRules
    .filter((rule) => rule.selectors.includes(`body.${bodyClass}`))
    .flatMap((rule) => [...rule.declarations]);
  return { ...root, ...Object.fromEntries(body), ...(VSCODE_THEME_VARS[theme]?.vars ?? {}) };
}

function color(theme: Theme, value: string, backdrop?: Rgb): Rgb {
  return resolveCssColor(value, { vars: tokens(theme), backdrop });
}

// Text colour `foreground` (a CSS value) on `ground` (a CSS value).
function ratio(theme: Theme, foreground: string, ground: string): number {
  const groundRgb = color(theme, ground, color(theme, "var(--color-bg)"));
  return contrastRatio(color(theme, foreground, groundRgb), groundRgb);
}

// A class's text colour on its own background (or the page's).
function ruleRatio(theme: Theme, selector: string, ground?: string, colorProperty = "color"): number {
  const foreground = declared(theme, selector, colorProperty);
  if (!foreground) throw new Error(`${selector} sets no ${colorProperty}`);
  const background = ground ?? declared(theme, selector, "background") ?? "var(--color-bg)";
  return ratio(theme, foreground, background);
}

const THEMES: Theme[] = ["standalone", ...LEDGER_THEMES, "vscode-fallback", "vscode-dark-modern", "vscode-light-modern", "vscode-high-contrast"];
// Every ground muted or accent text sits on: the page, inputs and list-box
// headers, and selected rows, cards and the config banner.
const GROUNDS = ["var(--color-bg)", "var(--color-surface)", "var(--color-surface-selected)"];

describe.each(THEMES)("theme contrast, %s", (theme) => {
  it("body text on the page", () => {
    expect(ratio(theme, "var(--color-text)", "var(--color-bg)")).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it.each(GROUNDS)("muted text (--color-text-muted and .text-muted) on %s", (ground) => {
    expect(ratio(theme, "var(--color-text-muted)", ground)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(ruleRatio(theme, ".text-muted", ground)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it.each(GROUNDS)("accent text (--color-accent-text: links, kickers, ghost buttons) on %s", (ground) => {
    expect(ratio(theme, "var(--color-accent-text)", ground)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  // Step 7 rules name roles (--color-on-accent, --color-accent-tint, ...) that
  // a page with no data-color-mode and no host adapter does not define; the
  // four ledger themes and the adapters below cover where they apply.
  const ROLE_RULES = [".btn-primary", ".seg-opt:has(input:checked)", ".tag-accent", ".tag-accent-2"];
  // The fallback theme has no host variables, so it pairs the shared body
  // rule's light --color-text with the dark block's tint: a mix no host sends.
  const rolePairing = (selector: string): boolean => !(theme === "standalone" && ROLE_RULES.includes(selector));
  const tagOnFallback = (selector: string): boolean => theme === "vscode-fallback" && selector.startsWith(".tag-accent");

  it.each([".btn-primary", ".seg-opt:has(input:checked)", '.filter-chip[aria-pressed="true"]', ".replay-channel--on"])(
    "button text on its button background (%s)",
    (selector) => {
      if (!rolePairing(selector)) return;
      expect(ruleRatio(theme, selector)).toBeGreaterThanOrEqual(AA_TEXT);
    },
  );

  it.each([
    "a",
    ".btn-ghost",
    ".tag-outline",
    ".card-kicker",
    ".tag-accent",
    ".tag-accent-2",
    ".tag-neutral",
    ".table th",
    ".field > label",
    ".card-meta",
    ".stat-tile-label",
    ".stat-tile-note",
    ".stat-tile-value--alert",
    ".failure-badge",
    ".hbar-value",
    ".findings-evidence",
    ".listbox-value--selected",
    ".listbox-value--alternative",
    ".listbox-value--excluded",
    ".selection-chip",
    ".severity-tag--critical",
    ".severity-tag--high",
    ".severity-tag--medium",
    ".severity-tag--low",
    ".severity-tag--info",
  ])("%s text on its background", (selector) => {
    if (!rolePairing(selector) || tagOnFallback(selector)) return;
    expect(ruleRatio(theme, selector)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  // Stand-in roles (migration.md step 4 follow-up): each text role against the
  // ground it is drawn on, in every mode and theme.
  it.each([
    ["danger text on the danger tint", "--color-danger-text", "--color-danger-tint"],
    ["strong-ground text on the critical severity ground", "--color-on-severity-strong", "--color-severity-critical"],
    ["strong-ground text on the high severity ground", "--color-on-severity-strong", "--color-severity-high"],
    ["strong-ground text on the selection ground", "--color-on-severity-strong", "--color-selection-ground"],
    ["pale-ground text on the medium severity ground", "--color-on-severity-pale", "--color-severity-medium"],
    ["pale-ground text on the low severity ground", "--color-on-severity-pale", "--color-severity-low"],
    ["excluded value text on the excluded ground", "--color-on-surface-excluded", "--color-surface-excluded"],
    ["text on the alternative ground", "--color-text", "--color-surface-alternative"],
    ["text on the list box ground", "--color-text", "--color-listbox-ground"],
    ["text on the hover wash", "--color-text", "--color-wash-hover"],
    ["muted text on the hover wash", "--color-text-muted", "--color-wash-hover"],
    ["accent text on the accent hover wash", "--color-accent-text", "--color-wash-accent-hover"],
    ["muted text on the tint a hovered session row takes", "--color-text-muted", "--color-accent-tint"],
    // Step 10, charts: the tooltip's text and footer on the overlay ground, and
    // the axis text and bar values on the selected band and row.
    ["text on the tooltip's overlay ground", "--color-text", "--color-surface-overlay"],
    ["muted footer text on the tooltip's overlay ground", "--color-text-muted", "--color-surface-overlay"],
    ["text on the selected band and row", "--color-text", "--color-accent-tint"],
  ])("%s", (_label, text, ground) => {
    expect(ratio(theme, `var(${text})`, `var(${ground})`)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  // Step 10, ListBox: the marks and the strike-through are drawn in the row's
  // own text color (currentColor), so each must reach 3:1 (WCAG 1.4.11) on the
  // row's ground. The filled mark and the hollow outline are the non-text cues.
  it.each([
    [".listbox-mark--filled", "background"],
    [".listbox-mark--hollow", "border"],
  ])("%s paints in the row's text color", (mark, property) => {
    expect(declared(theme, mark, property)).toContain("currentColor");
  });

  it.each([".listbox-value--selected", ".listbox-value--possible", ".listbox-value--alternative", ".listbox-value--excluded"])(
    "%s mark and strike-through (its text color) on its ground, 3:1",
    (selector) => {
      if (!rolePairing(selector)) return;
      expect(ruleRatio(theme, selector)).toBeGreaterThanOrEqual(3);
    },
  );

  // White at 75% on the selected value's green is 3.6:1.
  it("list-box counts aren't dimmed with opacity on the coloured value grounds", () => {
    expect(declared(theme, ".listbox-count", "opacity")).toBeUndefined();
  });

  it.each([".chart-tooltip", ".chart-tooltip-foot"])("%s text on its overlay ground", (selector) => {
    expect(ruleRatio(theme, selector, "var(--color-surface-overlay)")).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("chart axis text on the selected band", () => {
    expect(ruleRatio(theme, ".chart-axis-text", "var(--color-accent-tint)", "fill")).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("chart axis text on the page", () => {
    expect(ruleRatio(theme, ".chart-axis-text", undefined, "fill")).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it.each(Object.entries(PAYLOAD_TOKEN_COLORS))("turn inspector payload %s tokens on the page", (_kind, value) => {
    expect(ratio(theme, value, "var(--color-bg)")).toBeGreaterThanOrEqual(AA_TEXT);
  });
});

// Inline text colours in components, which the stylesheet checks above
// don't see: a muted mix weaker than --color-text-muted's, or the
// decorative --color-accent, would fall under 4.5:1.
describe("inline text colours in components", () => {
  const sources = readdirSync(srcDir, { recursive: true, encoding: "utf-8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .map((file) => [file, readFileSync(path.join(srcDir, file), "utf-8")] as const);

  it("mix --color-text with at least --color-text-muted's 70%", () => {
    const weak = sources.flatMap(([file, text]) =>
      [...text.matchAll(/color:\s*"color-mix\(in srgb, var\(--color-text\) (\d+)%/g)]
        .filter((match) => Number(match[1]) < 70)
        .map((match) => `${file}: ${match[0]}`),
    );
    expect(weak).toEqual([]);
  });

  it("never colour text with the decorative --color-accent or its lighter ramp steps", () => {
    const decorative = sources.flatMap(([file, text]) =>
      [...text.matchAll(/color:\s*"var\(--color-accent(-[2-6]00)?\)"/g)].map((match) => `${file}: ${match[0]}`),
    );
    expect(decorative).toEqual([]);
  });
});

// The categorical palette (cost-by-repository-and-project.md §11.7): eight
// identity colours in a fixed order, the dataviz reference palette, light
// steps on light grounds and dark steps on dark ones. They colour marks,
// not text, so the bar is WCAG 1.4.11's 3:1 for graphics.
describe("categorical series palette (cost-by-repository-and-project.md §11.7)", () => {
  const GRAPHICS = 3;
  const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
  const HUES = ["blue", "orange", "aqua", "yellow", "magenta", "green", "violet", "red"] as const;
  // Light steps: slots 2-5 (orange, aqua, yellow, magenta) are darkened so every
  // slot reaches 3:1 on a light ground too (step 10.17 G7, check 1.8).
  const LIGHT = ["#2a78d6", "#d4551f", "#118a60", "#9c6f00", "#c2417a", "#008300", "#6250d6", "#e34948"];
  const DARK = ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#008300", "#9085e9", "#e66767"];
  // The ledger's light mode sits on parchment (#ebe7e4), darker than the
  // Industry ground; the light steps still reach 3:1 there (lowest: red,
  // 3.2:1), so it pins them too. Its dark mode reuses the dark steps.
  // Step 4 of the Ledger v2 migration moved the ledger's dark green (slot 6)
  // to the tokens.json value, #2f9a2f, which is lighter than the Industry
  // dark green and reaches 3:1 on the ledger canvas with more margin.
  const LEDGER_LIGHT = LIGHT;
  const LEDGER_DARK = DARK.map((step, index) => (index === 5 ? "#2f9a2f" : step));
  // Step 5 maps the webview's series to the Ledger palette of the theme kind:
  // dark for Dark Modern (so slot 6 is #2f9a2f there too) and the contrast
  // palette for High Contrast.
  const LEDGER_CONTRAST = ["#6fb1ff", "#ff8f5c", "#3ddba0", "#f0c000", "#ff7fb0", "#6fdc6f", "#b3a6ff", "#ff8a8a"];
  // Paper reuses the light steps on white (lowest: red); High contrast takes
  // its own brighter steps from tokens.json, patterned like the VS Code High
  // Contrast theme, where colors alone flatten.
  const PAPER = LIGHT;
  const CONTRAST = ["#6fb1ff", "#ff8f5c", "#3ddba0", "#f0c000", "#ff7fb0", "#6fdc6f", "#b3a6ff", "#ff8a8a"];
  const SERIES_THEMES: { theme: Theme; steps: string[]; light: boolean; dashed: boolean }[] = [
    { theme: "standalone", steps: LIGHT, light: true, dashed: false },
    { theme: "standalone-light", steps: LEDGER_LIGHT, light: true, dashed: false },
    { theme: "standalone-dark", steps: LEDGER_DARK, light: false, dashed: false },
    { theme: "standalone-paper", steps: PAPER, light: true, dashed: false },
    { theme: "standalone-contrast", steps: CONTRAST, light: false, dashed: true },
    { theme: "vscode-light-modern", steps: LEDGER_LIGHT, light: true, dashed: false },
    { theme: "vscode-dark-modern", steps: LEDGER_DARK, light: false, dashed: false },
    { theme: "vscode-high-contrast", steps: LEDGER_CONTRAST, light: false, dashed: true },
  ];

  describe.each(SERIES_THEMES)("$theme", ({ theme, steps, dashed }) => {
    const value = (token: string) => tokens(theme)[token]?.toLowerCase();

    it("defines --color-series-1 to -8 in the fixed order", () => {
      expect(SLOTS.map((slot) => value(`--color-series-${slot}`))).toEqual(steps);
    });

    it.each(SLOTS.map((slot) => [slot, HUES[slot - 1]!] as const))("series %i (%s) reaches 3:1 against the page", (slot) => {
      expect(ratio(theme, `var(--color-series-${slot})`, "var(--color-bg)")).toBeGreaterThanOrEqual(GRAPHICS);
    });

    // The bare "standalone" theme has no color mode, and the app always sets one, so it resolves no role.
    it.runIf(colorModeScope(theme) !== undefined || bodyClassOf(theme) !== undefined)("waterfall increases and decreases (the cost-direction roles) differ and reach 3:1 on the page", () => {
      expect(ratio(theme, "var(--color-cost-up)", "var(--color-bg)")).toBeGreaterThanOrEqual(GRAPHICS);
      expect(ratio(theme, "var(--color-cost-down)", "var(--color-bg)")).toBeGreaterThanOrEqual(GRAPHICS);
    });

    it(dashed ? "series also differ by dash pattern (solid, 7 4, 2 3, in turn)" : "series lines are solid", () => {
      const expected = SLOTS.map((slot) => (dashed ? ["none", "7 4", "2 3"][(slot - 1) % 3] : "none"));
      expect(SLOTS.map((slot) => value(`--dash-series-${slot}`))).toEqual(expected);
    });
  });

  it("uses the light steps in a light High Contrast theme, whose body carries vscode-high-contrast too", () => {
    const declarations = Object.fromEntries(
      vscodeRules
        .filter((rule) => rule.selectors.includes("body.vscode-high-contrast.vscode-high-contrast-light"))
        .flatMap((rule) => [...rule.declarations]),
    );
    expect(SLOTS.map((slot) => declarations[`--color-series-${slot}`]?.toLowerCase())).toEqual(LIGHT);
  });

  // VS Code's own charts.* colours fall outside the lightness band on Dark
  // Modern (§11.7's correction), so no series follows them.
  it("never maps a series or diverging token to --vscode-charts-*", () => {
    const mapped = vscodeRules.flatMap((rule) =>
      [...rule.declarations]
        .filter(([name, declaredValue]) => /^--(color|dash)-(series|diverging)/.test(name) && declaredValue.includes("--vscode-charts"))
        .map(([name]) => name),
    );
    expect(mapped).toEqual([]);
  });

  // Tool-call status marks (step 10.17 G7): one value per status that reaches
  // 3:1 on every ground, so the same hex serves light, dark and both High
  // Contrast themes. Status is also told by pattern and icon, never colour alone.
  const STATUS_THEMES = ["standalone", ...LEDGER_THEMES, "vscode-light-modern", "vscode-dark-modern", "vscode-high-contrast"] as const;
  describe.each(STATUS_THEMES)("status colours in %s", (theme) => {
    it.each(["success", "error", "interrupted", "denied", "unknown"])("%s reaches 3:1 against the page", (status) => {
      expect(ratio(theme, `var(--color-status-${status})`, "var(--color-bg)")).toBeGreaterThanOrEqual(GRAPHICS);
    });
  });

  // A ninth series folds into "Other" (§11.6), never a generated hue.
  it("defines no ninth series colour", () => {
    const names = [...standaloneRules, ...vscodeRules].flatMap((rule) => [...rule.declarations.keys()]);
    expect(names.filter((name) => /^--color-series-(9|\d{2,})$/.test(name))).toEqual([]);
  });
});

// Ledger v2 phase 5, step 5: the roles theme-vscode.css maps for the webview,
// in the editor's own default themes. Text-like roles reach 4.5:1 on the page
// and on surfaces, and on the tint they are drawn on; marks reach WCAG
// 1.4.11's 3:1 on the page. The series and status marks are checked above.
describe.each(["vscode-light-modern", "vscode-dark-modern", "vscode-high-contrast"] as const)("Ledger roles in the webview, %s", (theme) => {
  const GRAPHICS = 3;
  const TEXT_ROLES = ["--color-danger-text", "--color-rust-text", "--color-cost-up-text", "--color-cost-down-text", "--color-json-key", "--color-json-literal", "--color-json-punct"];
  const MARK_ROLES = [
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
    "--color-cost-up",
    "--color-cost-down",
    "--color-cost-unknown",
    "--color-rust",
    "--color-focus",
  ];

  it.each(TEXT_ROLES.flatMap((role) => ["var(--color-bg)", "var(--color-surface)"].map((ground) => [role, ground] as const)))("%s text on %s", (role, ground) => {
    expect(ratio(theme, `var(${role})`, ground)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it.each([
    ["--color-danger-text", "--color-danger-tint"],
    ["--color-rust-text", "--color-rust-tint"],
    ["--color-on-accent", "--color-accent-fill"],
  ])("%s text on %s", (foreground, ground) => {
    expect(ratio(theme, `var(${foreground})`, `var(${ground})`)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it.each(MARK_ROLES)("%s reaches 3:1 against the page", (role) => {
    expect(ratio(theme, `var(${role})`, "var(--color-bg)")).toBeGreaterThanOrEqual(GRAPHICS);
  });

  // The hatching that tells stacked series and tool-call outcomes apart
  // (chart-parts.tsx) must show on every series and status mark. White
  // hatching is 2.6:1 on the dark Ledger error pink.
  const PATTERNED = [...[1, 2, 3, 4, 5, 6, 7, 8].map((slot) => `--color-series-${slot}`), ...["success", "error", "interrupted", "denied", "unknown"].map((status) => `--color-status-${status}`)];
  it.each(PATTERNED)("the pattern hatch reaches 3:1 on %s", (role) => {
    expect(ratio(theme, PATTERN_HATCH, `var(${role})`)).toBeGreaterThanOrEqual(GRAPHICS);
  });
});

// The standalone app's hatching, per color mode: every patterned fill needs
// the hatch at 3:1 (the webview's block above covers its own themes).
describe.each(LEDGER_THEMES)("pattern hatch in %s", (theme) => {
  const FILLS = [...[1, 2, 3, 4, 5, 6, 7, 8].map((slot) => `--color-series-${slot}`), ...["success", "error", "interrupted", "denied", "unknown"].map((status) => `--color-status-${status}`)];
  it.each(FILLS)("the pattern hatch reaches 3:1 on %s", (role) => {
    // Where a mode sets no --pattern-hatch the fallback is white (at 90%, so
    // pure white here is the generous case).
    const hatch = tokens(theme)["--pattern-hatch"] ?? "#ffffff";
    expect(ratio(theme, hatch, `var(${role})`)).toBeGreaterThanOrEqual(3);
  });
});

// Phase 16 SR16: the savings bars (SavingsRow.tsx) draw the likely low end
// solid and the possible rest hatched. The words carry the meaning, but the
// two parts must still be told apart without colour: the hatch is the cue,
// so its stripes and the solid fill reach WCAG 1.4.11's 3:1 on the track.
describe("savings bars (SR16)", () => {
  const GRAPHICS = 3;
  const firstColour = (value: string | undefined): string => {
    const match = /var\(--[a-z0-9-]+\)/.exec(value ?? "");
    if (!match) throw new Error(`no colour token in ${value}`);
    return match[0];
  };

  describe.each(THEMES)("%s", (theme) => {
    const track = () => declared(theme, ".savings-bar", "background") ?? "";

    it("the solid part reaches 3:1 on the track", () => {
      expect(ratio(theme, firstColour(declared(theme, ".savings-bar-sure", "background")), track())).toBeGreaterThanOrEqual(GRAPHICS);
    });

    it.each([".savings-bar-maybe", ".savings-bar--sim .savings-bar-maybe"])("the hatch stripes of %s reach 3:1 on the track", (selector) => {
      expect(ratio(theme, firstColour(declared(theme, selector, "background")), track())).toBeGreaterThanOrEqual(GRAPHICS);
    });
  });
});

// The ledger's hairlines are faint by design, so the boundaries a reader
// needs to find a control or the focus carry WCAG 1.4.11's 3:1 instead: the
// input border and the accent (focus outline, caret, marks) on the page and
// on panels.
describe.each(LEDGER_THEMES)("ledger boundaries, %s", (theme) => {
  const GRAPHICS = 3;
  const PANEL_GROUNDS = ["var(--color-bg)", "var(--color-surface)"];

  // Through a token, not a scoped .input rule: that would outrank
  // .input:hover and .input:focus-visible and hide their feedback.
  it("draws the input border in --color-border-strong (step 7; every adapter maps it)", () => {
    expect(declared(theme, ".input", "border")).toContain("var(--color-border-strong)");
  });

  it.each(PANEL_GROUNDS)("the control border reaches 3:1 on %s", (ground) => {
    expect(ratio(theme, "var(--color-border-frame)", ground)).toBeGreaterThanOrEqual(GRAPHICS);
  });

  it.each(PANEL_GROUNDS)("the accent reaches 3:1 on %s", (ground) => {
    expect(ratio(theme, "var(--color-accent)", ground)).toBeGreaterThanOrEqual(GRAPHICS);
  });

  // L6: a segmented control's focus ring is drawn inside the option, and
  // keyboard focus lands on the checked one, whose fill is --color-accent-fill.
  // An accent ring there was 1:1 in dark and 1.3:1 in light: invisible.
  it("the focus ring on a checked segment reaches 3:1 on its fill", () => {
    const ring = declared(theme, ".seg-opt:has(input:checked)", "outline-color");
    expect(ring).toBeDefined();
    expect(ratio(theme, ring!, "var(--color-accent-fill)")).toBeGreaterThanOrEqual(GRAPHICS);
  });
});

// The L3 component rules use the attribute-presence form
// html[data-color-mode] <selector> (both modes); the harness must resolve
// them, or a colour they set goes unchecked and the base rule's is checked
// instead.
describe("contrast harness resolves the ledger's shared component rules", () => {
  it.each(LEDGER_THEMES)("reads html[data-color-mode] .card-kicker in %s", (theme) => {
    expect(declared(theme, ".card-kicker", "color")).toBe("var(--color-text-muted)");
  });

  it("keeps the base rule outside the colour modes", () => {
    expect(declared("standalone", ".card-kicker", "color")).toBe("var(--color-accent-text)");
  });
});

// Dialog (migration step 10): text, muted text and the title are drawn on
// --color-surface-overlay, not on the page, in every mode and in the webview
// themes (the extension webview shows the app's dialogs).
describe.each(THEMES)("dialog text on the overlay ground, %s", (theme) => {
  // The bare standalone :root and the webview fallback define no overlay role
  // of their own; the ledger modes, the adapters and the light roles they pair with do.
  const OVERLAY = "var(--color-surface-overlay)";

  it("reads the overlay ground, never a transparent one", () => {
    const ground = declared(theme, ".dialog", "background");
    expect(ground).toBe(OVERLAY);
  });

  it("text and the title reach 4.5:1", () => {
    expect(ratio(theme, "var(--color-text)", OVERLAY)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(declared(theme, ".dialog-title", "color") ?? "var(--color-text)").toBe("var(--color-text)");
  });

  it("muted text reaches 4.5:1", () => {
    expect(ratio(theme, "var(--color-text-muted)", OVERLAY)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("accent text (links, ghost buttons) reaches 4.5:1", () => {
    expect(ratio(theme, "var(--color-accent-text)", OVERLAY)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("the edge reaches 3:1 on the overlay ground", () => {
    if (!LEDGER_THEMES.includes(theme as (typeof LEDGER_THEMES)[number])) return;
    expect(ratio(theme, "var(--color-border-strong)", OVERLAY)).toBeGreaterThanOrEqual(3);
  });

  it("text on the preview ground (--color-surface-sunken) reaches 4.5:1", () => {
    expect(ratio(theme, "var(--color-text)", "var(--color-surface-sunken)")).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("dialog body text is not dimmed with opacity", () => {
    expect(declared(theme, ".dialog-body", "opacity") ?? "1").toBe("1");
  });
});

// Drawer (migration step 10): the side drawer is the overlay ground too, and
// shows text, muted text, links and ghost buttons on it (the head's Close
// button, the foot's buttons) in every mode and in the webview themes.
describe.each(THEMES)("side drawer text on the overlay ground, %s", (theme) => {
  const OVERLAY = "var(--color-surface-overlay)";

  it("reads the overlay ground, never a transparent one", () => {
    expect(declared(theme, ".drawer--side", "background")).toBe(OVERLAY);
  });

  it("text and the title reach 4.5:1", () => {
    expect(ratio(theme, "var(--color-text)", OVERLAY)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(declared(theme, ".drawer--side .drawer-title", "color") ?? "var(--color-text)").toBe("var(--color-text)");
  });

  it("muted text reaches 4.5:1", () => {
    expect(ratio(theme, "var(--color-text-muted)", OVERLAY)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("accent text (links, ghost buttons) reaches 4.5:1", () => {
    expect(ratio(theme, "var(--color-accent-text)", OVERLAY)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("the edge reaches 3:1 on the overlay ground", () => {
    if (!LEDGER_THEMES.includes(theme as (typeof LEDGER_THEMES)[number])) return;
    expect(ratio(theme, "var(--color-border-strong)", OVERLAY)).toBeGreaterThanOrEqual(3);
  });

  it("drawer text is not dimmed with opacity", () => {
    for (const selector of [".drawer--side", ".drawer-body", ".drawer-foot"]) expect(declared(theme, selector, "opacity") ?? "1", selector).toBe("1");
  });
});

// Ledger v2 step 10: empty, loading and error states (AsyncView). The empty
// frame has no ground of its own, so its text sits on the page or on a card.
describe.each(THEMES)("async states, %s", (theme) => {
  it.each(["var(--color-bg)", "var(--color-surface)"])("empty-state title and help text on %s", (ground) => {
    expect(ruleRatio(theme, ".async-empty-title", ground)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(ruleRatio(theme, ".async-empty-body", ground)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("error text and its icon on the danger tint", () => {
    expect(ruleRatio(theme, ".async-error-message")).toBeGreaterThanOrEqual(AA_TEXT);
    expect(ruleRatio(theme, ".async-error-icon", "var(--color-danger-tint)")).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("the progress bar reaches 3:1 on its track", () => {
    expect(ruleRatio(theme, ".async-progress-bar", "var(--color-surface-sunken)", "background")).toBeGreaterThanOrEqual(3);
  });
});

// Ledger v2 step 10, session list: the title and the meta line on the row's
// ground (the page, as the list's frame has none), on the hover ground and on
// the current row's ground, and the current row's inset rule on its ground and
// on the hover ground (the rule is what tells a current row from a hovered one).
describe.each(THEMES)("session list rows, %s", (theme) => {
  function declaredGround(selector: string): string {
    const value = declared(theme, selector, "background");
    if (!value) throw new Error(`${selector} sets no background`);
    return value;
  }
  const GROUNDS_OF_ROWS = {
    "the row ground": "var(--color-bg)",
    "the hover ground": declaredGround(".session-row:hover"),
    "the current row ground": declaredGround(".session-row--selected"),
  };

  it.each(Object.entries(GROUNDS_OF_ROWS))("title text on %s reaches 4.5:1", (_name, ground) => {
    expect(ratio(theme, declared(theme, ".session-row-title", "color") ?? "var(--color-text)", ground)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it.each(Object.entries(GROUNDS_OF_ROWS))("meta text on %s reaches 4.5:1", (_name, ground) => {
    expect(ratio(theme, declared(theme, ".session-row-meta", "color")!, ground)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it.each(["the current row ground", "the hover ground"] as const)("the inset rule reaches 3:1 on %s", (name) => {
    const shadow = declared(theme, ".session-row--selected", "box-shadow")!;
    const rule = /^inset 2px 0 0 (.+)$/.exec(shadow)?.[1];
    expect(rule, shadow).toBeDefined();
    expect(ratio(theme, rule!, GROUNDS_OF_ROWS[name])).toBeGreaterThanOrEqual(3);
  });
});

// The AppHeader brand glyph (a graphic: 3:1): the square on the page ground the
// header sits on, and the bars on the square. The header is hidden in the VS
// Code webview, so only the standalone themes apply.
describe.each(["standalone", ...LEDGER_THEMES] as Theme[])("brand glyph in the header, %s", (theme) => {
  it("the square reaches 3:1 on the header ground", () => {
    expect(ratio(theme, declared(theme, ".nav-logo-ground", "fill")!, declared(theme, ".nav", "background") ?? "var(--color-bg)")).toBeGreaterThanOrEqual(3);
  });

  it("the bars reach 3:1 on the square", () => {
    expect(ratio(theme, declared(theme, ".nav-logo-bars", "stroke")!, declared(theme, ".nav-logo-ground", "fill")!)).toBeGreaterThanOrEqual(3);
  });
});

// The header's server warning (text on the danger tint, 4.5:1; its triangle,
// a graphic, 3:1) and the Display panel's muted Server line on the panel
// ground. The webview hides the warning but can show the panel line.
describe.each(THEMES)("server status, %s", (theme) => {
  it("the Server line is 4.5:1 on the Display panel ground", () => {
    expect(ratio(theme, declared(theme, ".display-menu-server", "color")!, declared(theme, ".display-menu-panel", "background")!)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("the warning's text is 4.5:1 on its tint and its triangle 3:1", () => {
    const ground = declared(theme, ".server-warning", "background")!;
    expect(ratio(theme, declared(theme, ".server-warning", "color")!, ground)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(ratio(theme, declared(theme, ".server-warning-icon", "color")!, ground)).toBeGreaterThanOrEqual(3);
  });
});

// Ledger v2 step 10, Tabs: the labels on the page ground (muted, hover and
// selected), and the selected tab's 2px underline, the shape cue that does not
// rely on the label color, at 3:1 on the page; the hover underline too, and
// the focus ring drawn inside the tab.
describe.each(THEMES)("tabs, %s", (theme) => {
  const GROUND = "var(--color-bg)";
  const selector = '.tab[aria-selected="true"]';

  it("the muted, hovered and selected labels reach 4.5:1 on the page", () => {
    expect(ruleRatio(theme, ".tab", GROUND)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(ruleRatio(theme, ".tab:hover", GROUND)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(ruleRatio(theme, selector, GROUND)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(ruleRatio(theme, ".tab-count", GROUND)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it("the selected underline is 2px and reaches 3:1 on the page", () => {
    expect(declared(theme, ".tab", "border-bottom")).toBe("2px solid transparent");
    expect(ruleRatio(theme, selector, GROUND, "border-bottom-color")).toBeGreaterThanOrEqual(3);
  });

  it("the hover underline reaches 3:1 on the page in the ledger modes", () => {
    if (!LEDGER_THEMES.includes(theme as (typeof LEDGER_THEMES)[number])) return;
    expect(ruleRatio(theme, ".tab:hover", GROUND, "border-bottom-color")).toBeGreaterThanOrEqual(3);
  });

  it("the focus ring reaches 3:1 on the page", () => {
    const ring = /^2px solid (.+)$/.exec(declared(theme, ".tab:focus-visible", "outline") ?? "")?.[1];
    expect(ring).toBeDefined();
    expect(ratio(theme, ring!, GROUND)).toBeGreaterThanOrEqual(3);
  });
});

// Ledger v2 step 10, TimelineScrubber: the strip sits on the page ground (its
// frame has none). Its columns, the current turn's fill and ring, the hatch of
// an unknown turn, a compaction turn's cap and the baseline are graphics
// (3:1); the head, the kicker and the key hint are text (4.5:1).
describe.each(THEMES)("timeline scrubber, %s", (theme) => {
  const GROUND = "var(--color-bg)";
  const CURRENT = '.scrubber-turn[aria-current="true"]';
  const ringOf = (selector: string): string => {
    const ring = /^2px solid (.+)$/.exec(declared(theme, selector, "outline") ?? "")?.[1];
    if (!ring) throw new Error(`${selector} draws no 2px ring`);
    return ring;
  };

  it("a column and the current turn's fill reach 3:1 on the page", () => {
    expect(ruleRatio(theme, ".scrubber-turn", GROUND, "background")).toBeGreaterThanOrEqual(3);
    expect(ruleRatio(theme, CURRENT, GROUND, "background")).toBeGreaterThanOrEqual(3);
  });

  it("the current turn's ring and the slider's focus ring reach 3:1 on the page", () => {
    expect(ratio(theme, ringOf(CURRENT), GROUND)).toBeGreaterThanOrEqual(3);
    expect(ratio(theme, ringOf(".scrubber-track:focus-visible"), GROUND)).toBeGreaterThanOrEqual(3);
  });

  it("an unknown turn's hatch reaches 3:1 on the page", () => {
    const hatch = /repeating-linear-gradient\(135deg, (var\(--[\w-]+\)) 0 2px/.exec(declared(theme, ".scrubber-turn.is-unknown", "background") ?? "")?.[1];
    expect(hatch).toBeDefined();
    expect(ratio(theme, hatch!, GROUND)).toBeGreaterThanOrEqual(3);
  });

  it("a compaction turn's cap reaches 3:1 on the page", () => {
    const cap = /^4px solid (.+)$/.exec(declared(theme, ".scrubber-turn.is-compaction", "border-top") ?? "")?.[1];
    expect(cap).toBeDefined();
    expect(ratio(theme, cap!, GROUND)).toBeGreaterThanOrEqual(3);
  });

  it("the baseline reaches 3:1 on the page in the ledger modes", () => {
    if (!LEDGER_THEMES.includes(theme as (typeof LEDGER_THEMES)[number])) return;
    const baseline = /^1px solid (.+)$/.exec(declared(theme, ".scrubber-track", "border-bottom") ?? "")?.[1];
    expect(ratio(theme, baseline!, GROUND)).toBeGreaterThanOrEqual(3);
  });

  it("the kicker and the key hint reach 4.5:1 on the page", () => {
    expect(ruleRatio(theme, ".scrubber-kicker", GROUND)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(ruleRatio(theme, ".scrubber-hint", GROUND)).toBeGreaterThanOrEqual(AA_TEXT);
  });
});
