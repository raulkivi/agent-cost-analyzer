// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { contrastRatio, type Rgb } from "@agent-cost-analyzer/ui-kit/lib/contrast";
import { describe, expect, it } from "vitest";
import { cascadeVars, parseRules, resolveColor } from "./css-vars.js";
import { CLAUDE_SETS, FALLBACK_SETS, SHEETS, VSCODE_SETS, type HostSet } from "./host-sets.js";

// Plan §5 / task A6: text at 4.5:1 or more and marks at 3:1 or more, in light
// and dark, against the fallbacks (a host that sends nothing), the recorded
// Claude set and the resolved VS Code set. The token values are read from the
// real stylesheets, so these guard theme-mcp-host.css and brand.css.
//
// The view is transparent, so it is drawn on the host's own ground: its page
// (background-primary) or the chat it sits in (secondary, tertiary); the
// fallbacks assume --brand-fb-ground. Cards and tiles use --color-surface.

const TEXT = 4.5;
const MARK = 3;

// The Ledger roles theme-mcp-host.css maps (step 5): text-like roles at 4.5:1
// and marks (series, status, prompt categories, cost direction, the strong
// accent the turn chart's markers use) at 3:1, on every ground.
const TEXT_ROLES = ["--color-danger-text", "--color-rust-text", "--color-cost-up-text", "--color-cost-down-text", "--color-json-key", "--color-json-literal", "--color-json-punct"];
const MARK_ROLES = [
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((slot) => `--color-series-${slot}`),
  ...["success", "error", "interrupted", "denied", "unknown"].map((status) => `--color-status-${status}`),
  ...["identity", "work", "tools", "style", "yours", "skills", "memory", "agents", "workspace", "other"].map((category) => `--color-prompt-${category}`),
  "--color-cost-up",
  "--color-cost-down",
  "--color-cost-unknown",
  "--color-accent-fill-active",
];

interface Check {
  label: string;
  ratio: number;
  minimum: number;
}

function checksFor(set: HostSet): Check[] {
  const vars = cascadeVars(SHEETS, { theme: set.theme, hostVars: set.hostVars });
  const colour = (value: string, backdrop?: Rgb) => resolveColor(value, vars, set.theme, backdrop);
  const hasHostGrounds = "--color-background-primary" in set.hostVars;
  const grounds = hasHostGrounds
    ? ["var(--color-background-primary)", "var(--color-background-secondary)", "var(--color-background-tertiary)"]
    : ["var(--brand-fb-ground)"];
  const backgrounds = [...grounds, "var(--color-surface)"];

  const checks: Check[] = [];
  for (const background of backgrounds) {
    const ground = colour(background);
    const on = (token: string, minimum: number) =>
      checks.push({ label: `${token} on ${background}`, ratio: contrastRatio(colour(`var(${token})`, ground), ground), minimum });
    on("--color-text", TEXT);
    on("--color-text-muted", TEXT);
    on("--color-accent-text", TEXT);
    on("--color-accent", MARK);
    on("--color-accent-fill", MARK);
    // Ledger v2 phase 5, step 5: the roles theme-mcp-host.css maps, on the
    // recorded hosts and on the fallbacks. The product mark is drawn in
    // --color-accent-fill, checked above.
    for (const token of TEXT_ROLES) on(token, TEXT);
    for (const token of MARK_ROLES) on(token, MARK);
  }

  const pair = (foreground: string, background: string, minimum: number) => {
    const ground = colour(grounds[0]!);
    checks.push({
      label: `${foreground} on ${background}`,
      ratio: contrastRatio(colour(`var(${foreground})`, ground), colour(`var(${background})`, ground)),
      minimum,
    });
  };
  // Labels on filled controls and on the tinted tags.
  pair("--color-on-accent", "--color-accent-fill", TEXT);
  pair("--color-danger-text", "--color-danger-tint", TEXT);
  pair("--color-rust-text", "--color-rust-tint", TEXT);
  // Accent text on the tinted rows and tags (U1's open turn and subagent
  // runs, U14's changed statement lines; the e2e axe checks found them).
  pair("--color-accent-text", "--color-accent-100", TEXT);
  pair("--color-accent-text", "--color-neutral-100", TEXT);
  pair("--color-accent-800", "--color-accent-100", TEXT);
  pair("--color-accent-2-800", "--color-accent-2-100", TEXT);
  pair("--color-neutral-800", "--color-neutral-100", TEXT);
  pair("--color-neutral-800", "--color-neutral-200", TEXT);
  // Step 10, charts: the web app's ChartTooltip (title, rows and muted footer)
  // sits on the overlay role. The views draw tooltips as SVG titles, so this
  // guards the role a host-themed tooltip would take.
  pair("--color-text", "--color-surface-overlay", TEXT);
  pair("--color-text-muted", "--color-surface-overlay", TEXT);
  return checks;
}

// U11's waterfall (A23): a rise in the cost-up role, a fall in the cost-down
// role (owner decision 2026-12-12, replacing the host's danger and success
// colors of 2026-11-10), the period totals in the
// brand's data colour. The bars and their key swatches are graphics, so they
// need 3:1 against every ground and the surface. theme.css's series 1 failed
// on Claude dark (2.99:1), and its cost-up rust and series-6 green on a dark
// host that sends nothing, so the dark fallbacks are brand.css's own. The
// fills are read from the stylesheet.
const COST_CHANGE_CSS = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src/views/cost-change/cost-change.css"), "utf8");

function declared(css: string, selector: string, property: "fill" | "background"): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`${escaped}\\s*\\{\\s*${property}:\\s*([^;]+);`).exec(css);
  if (!match) throw new Error(`No ${property} for ${selector}`);
  return match[1]!.trim();
}
const fillOf = (css: string, selector: string) => declared(css, selector, "fill");

const WATERFALL_FILLS = {
  rise: fillOf(COST_CHANGE_CSS, ".cv-waterfall .waterfall-increase"),
  fall: fillOf(COST_CHANGE_CSS, ".cv-waterfall .waterfall-decrease"),
  "period total": fillOf(COST_CHANGE_CSS, ".cv-waterfall .waterfall-total"),
};

function waterfallChecksFor(set: HostSet): Check[] {
  const vars = cascadeVars(SHEETS, { theme: set.theme, hostVars: set.hostVars });
  const colour = (value: string, backdrop?: Rgb) => resolveColor(value, vars, set.theme, backdrop);
  const grounds = "--color-background-primary" in set.hostVars ? ["var(--color-background-primary)", "var(--color-background-secondary)", "var(--color-background-tertiary)"] : ["var(--brand-fb-ground)"];
  return [...grounds, "var(--color-surface)"].flatMap((background) => {
    const ground = colour(background);
    return Object.entries(WATERFALL_FILLS).map(([mark, fill]) => ({ label: `U11 ${mark} (${fill}) on ${background}`, ratio: contrastRatio(colour(fill, ground), ground), minimum: MARK }));
  });
}

const ALL_SETS = [...FALLBACK_SETS, ...CLAUDE_SETS, ...VSCODE_SETS];

describe.each(ALL_SETS)("contrast: $name", (set) => {
  const checks = checksFor(set);

  it("covers the text and mark pairs it is meant to", () => {
    // Five tokens and the role lists on every ground plus the surface, then
    // eleven fill/tag pairs.
    const recorded = "--color-background-primary" in set.hostVars;
    const perGround = 5 + TEXT_ROLES.length + MARK_ROLES.length;
    expect(checks).toHaveLength(perGround * ((recorded ? 3 : 1) + 1) + 11);
  });

  it.each(checks.map((check) => [check.label, check] as const))("%s", (_label, check) => {
    expect(check.ratio, `${check.ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(check.minimum);
  });
});

describe("U11 waterfall fills", () => {
  // Ledger v2 step 8 (owner decision 2026-12-12): a rise is the cost-up rust
  // and a fall the cost-down blue, as in the standalone app, in place of the
  // host's danger and success colors.
  it("are the cost-up and cost-down roles and the brand's data color", () => {
    expect(WATERFALL_FILLS).toEqual({
      rise: "var(--color-cost-up)",
      fall: "var(--color-cost-down)",
      "period total": "var(--color-accent)",
    });
  });

  it("fall back to the cost-up rust (a rise) and series-6 green on a light host that sends nothing", () => {
    const vars = cascadeVars(SHEETS, { theme: "light", hostVars: {} });
    expect(resolveColor("var(--brand-fb-danger)", vars, "light")).toEqual(resolveColor("var(--color-cost-up)", vars, "light"));
    expect(resolveColor("var(--brand-fb-success)", vars, "light")).toEqual(resolveColor("var(--color-series-6)", vars, "light"));
  });

  it("are what the key's swatches show", () => {
    expect(declared(COST_CHANGE_CSS, ".cv-swatch--increase", "background")).toBe(WATERFALL_FILLS.rise);
    expect(declared(COST_CHANGE_CSS, ".cv-swatch--decrease", "background")).toBe(WATERFALL_FILLS.fall);
    expect(declared(COST_CHANGE_CSS, ".cv-swatch--total", "background")).toBe(WATERFALL_FILLS["period total"]);
  });
});

describe.each(ALL_SETS)("contrast of U11's waterfall marks: $name", (set) => {
  it.each(waterfallChecksFor(set).map((check) => [check.label, check] as const))("%s", (_label, check) => {
    expect(check.ratio, `${check.ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(check.minimum);
  });
});

// A32: Increment 3 writes rises and falls as text (U12's change and
// difference, U13's percentages), now in the cost-direction text roles, and
// U15's failed self-check in the danger text role (Ledger v2 step 8). Text
// needs 4.5:1, not the 3:1 of U11's bars. Every `color:` in a view stylesheet
// that names a danger, success or cost-direction text role is checked here; an
// icon beside words is decorative and is not text.
const VIEWS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src/views");

function viewStylesheets(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? viewStylesheets(path.join(dir, entry.name)) : entry.name.endsWith(".css") ? [path.join(dir, entry.name)] : []));
}

const TONED_TEXT = viewStylesheets(VIEWS_DIR).flatMap((file) =>
  parseRules(readFileSync(file, "utf8")).flatMap((rule) =>
    rule.declarations
      .filter(([property, value]) => property === "color" && /danger|success|--color-cost-(up|down)-text/.test(value))
      .flatMap(([, value]) => rule.selectors.filter((selector) => !/-icon\b/.test(selector)).map((selector) => ({ file: path.basename(file), selector, value }))),
  ),
);

function tonedTextChecksFor(set: HostSet): Check[] {
  const vars = cascadeVars(SHEETS, { theme: set.theme, hostVars: set.hostVars });
  const colour = (value: string, backdrop?: Rgb) => resolveColor(value, vars, set.theme, backdrop);
  const grounds = "--color-background-primary" in set.hostVars ? ["var(--color-background-primary)", "var(--color-background-secondary)", "var(--color-background-tertiary)"] : ["var(--brand-fb-ground)"];
  return [...grounds, "var(--color-surface)"].flatMap((background) => {
    const ground = colour(background);
    return TONED_TEXT.map(({ file, selector, value }) => ({ label: `${file} ${selector} (${value}) on ${background}`, ratio: contrastRatio(colour(value, ground), ground), minimum: TEXT }));
  });
}

describe("rise and fall written as text (A32)", () => {
  it("finds the toned text in U12, U13 and U15", () => {
    expect(TONED_TEXT.map(({ selector }) => selector).sort()).toEqual([".est-failed", ".pc-fall", ".pc-rise", ".rp-change--decrease", ".rp-change--increase", ".rp-money--decrease", ".rp-money--increase"]);
  });
});

describe.each(ALL_SETS)("contrast of rise and fall text: $name", (set) => {
  it.each(tonedTextChecksFor(set).map((check) => [check.label, check] as const))("%s", (_label, check) => {
    expect(check.ratio, `${check.ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(check.minimum);
  });
});

// The lighter series 5, agents and JSON punctuation steps are for a dark host
// that sends no ground; a host that sends variables keeps the Ledger values.
describe("dark fallback steps apply only without host variables", () => {
  const LEDGER_DARK_VALUES = { "--color-series-5": "#d55181", "--color-prompt-agents": "#9862bd", "--color-json-punct": undefined };
  it.each([...CLAUDE_SETS, ...VSCODE_SETS].filter((set) => set.theme === "dark"))("$name keeps the Ledger dark colors", (set) => {
    const vars = cascadeVars(SHEETS, { theme: set.theme, hostVars: set.hostVars });
    for (const [token, expected] of Object.entries(LEDGER_DARK_VALUES)) {
      if (expected) expect(resolveColor(`var(${token})`, vars, "dark")).toEqual(resolveColor(expected, vars, "dark"));
    }
  });

  it("the no-host dark fallback uses its own lighter steps", () => {
    const vars = cascadeVars(SHEETS, { theme: "dark", hostVars: {} });
    expect(resolveColor("var(--color-series-5)", vars, "dark")).toEqual(resolveColor("#da5a89", vars, "dark"));
    expect(resolveColor("var(--color-prompt-agents)", vars, "dark")).toEqual(resolveColor("#a56dc9", vars, "dark"));
  });
});

describe("contrast: tightest margins (informational)", () => {
  it("lists the closest pairs", () => {
    const rows = ALL_SETS.flatMap((set) => [...checksFor(set), ...waterfallChecksFor(set), ...tonedTextChecksFor(set)].map((check) => ({ set: set.name, ...check, margin: check.ratio / check.minimum })));
    rows.sort((a, b) => a.margin - b.margin);
    for (const row of rows.slice(0, 8)) console.info(`${row.ratio.toFixed(2)}:1 (min ${row.minimum}) ${row.set}: ${row.label}`);
    expect(rows.length).toBeGreaterThan(0);
  });
});
