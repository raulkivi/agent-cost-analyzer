// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrastRatio, resolveCssColor } from "./lib/contrast.js";

// The ledger theme (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/dense-ledger-ui.md L1, D1): its palette, dark mode and
// fonts live in theme.css under html[data-color-mode], which only the
// standalone app sets. The VS Code webview and the MCP Apps views import the
// same file and must keep the Industry :root, so no ledger rule may reach
// them (mirrors theme-vscode.test.ts's scoping check).

const srcDir = path.dirname(fileURLToPath(import.meta.url));
// Light and Dark since Phase 17; Paper and High contrast since Ledger v2
// phase 5 step 5a. The scheme is what each tells native controls to draw.
const MODES = ["light", "dark", "paper", "contrast"] as const;
const SCHEME: Record<(typeof MODES)[number], "light" | "dark"> = { light: "light", dark: "dark", paper: "light", contrast: "dark" };
const scopeOf = (mode: (typeof MODES)[number]) => `html[data-color-mode="${mode}"]`;

interface Rule {
  selectors: string[];
  declarations: Map<string, string>;
}

// Flat rules only: an @media block's inner rules come out with the at-rule
// glued to their first selector, which the scoping check then rejects.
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

const css = readFileSync(path.join(srcDir, "theme.css"), "utf-8");
const rules = parseRules(css);
// The app loads the generated roles before theme.css (main.tsx): since step 4
// of the Ledger v2 migration, an old name in theme.css is an alias of a role,
// and the status colors come from tokens.css alone.
const roleRules = parseRules(readFileSync(path.join(srcDir, "../../ui-kit/src/tokens/tokens.css"), "utf-8"));
const root = rules.find((rule) => rule.selectors.includes(":root"))!.declarations;

function modeTokens(mode: (typeof MODES)[number]): Map<string, string> {
  return new Map([...roleRules, ...rules].filter((rule) => rule.selectors.includes(scopeOf(mode))).flatMap((rule) => [...rule.declarations]));
}

describe("ledger colour modes in theme.css (dense-ledger-ui.md L1)", () => {
  it("scopes every rule that mentions data-color-mode under html[data-color-mode=\"light\", \"dark\", \"paper\" or \"contrast\"]", () => {
    const scoped = rules.filter((rule) => rule.selectors.some((selector) => selector.includes("data-color-mode")));

    expect(scoped.length).toBeGreaterThan(0);
    for (const selector of scoped.flatMap((rule) => rule.selectors)) {
      // Either one mode, or the attribute-presence form the ledger component
      // rules use (L3): any mode, so light and dark share one rule.
      expect(selector).toMatch(/^html\[data-color-mode(="(light|dark|paper|contrast)")?\](?![\w-])/);
    }
  });

  it("keeps the ledger out of the MCP Apps' html[data-theme] switch", () => {
    expect(css).not.toMatch(/data-theme/);
  });

  // The Industry set stays the fallback for the VS Code webview and MCP Apps
  // (brand.css duplicates these values and mcp-apps tests pin them).
  it.each([
    ["--color-bg", "#f2f2f3"],
    ["--color-surface", "#e9e9ea"],
    ["--color-text", "#1d1f20"],
    ["--color-accent", "#5980a6"],
    ["--color-accent-text", "#416180"],
    ["--color-accent-fill", "#416180"],
    ["--color-series-1", "#2a78d6"],
    ["--font-body", '"Barlow", system-ui, sans-serif'],
    ["--font-heading", '"Barlow Condensed", system-ui, sans-serif'],
    ["--radius-md", "4px"],
  ])("leaves :root's %s at the Industry %s", (token, value) => {
    expect(root.get(token)).toBe(value);
  });

  it("gives :root the mono and prose font roles, with fallbacks that keep today's rendering", () => {
    expect(root.get("--font-mono")).toBe("ui-monospace, SFMono-Regular, Menlo, Consolas, monospace");
    expect(root.get("--font-prose")).toBe("var(--font-body)");
  });

  // theme-vscode.test.ts wants every derived :root token redeclared for the
  // webview; ledger-only tokens stay out of :root so it gains none.
  it("keeps the ledger-only control border out of :root", () => {
    expect(root.has("--color-control-border")).toBe(false);
  });

  describe.each(MODES)("%s mode", (mode) => {
    const tokens = modeTokens(mode);

    it.each([
      "--color-bg",
      "--color-surface",
      "--color-text",
      "--color-text-muted",
      "--color-accent",
      "--color-accent-2",
      "--color-accent-text",
      "--color-accent-fill",
      "--color-divider",
      "--color-control-border",
      "--color-accent-100",
      "--color-accent-800",
      "--color-accent-900",
      "--color-accent-2-100",
      "--color-accent-2-800",
      "--color-neutral-100",
      "--color-neutral-200",
      "--color-neutral-800",
      "--color-series-1",
      "--color-series-8",
      "--color-status-success",
      "--font-body",
      "--font-heading",
      "--font-mono",
      "--font-prose",
    ])("declares %s", (token) => {
      expect(tokens.has(token), token).toBe(true);
    });

    // Ledger v2 step 6: Plex Sans for the UI and figures, Plex Mono only for
    // identifiers, code and payloads; the serif stays for prose.
    it("sets the sans stack for the UI, the mono stack for identifiers and the serif for prose", () => {
      expect(tokens.get("--font-mono")).toMatch(/^"IBM Plex Mono", ui-monospace,/);
      expect(tokens.get("--font-body")).toMatch(/^"IBM Plex Sans", system-ui,/);
      expect(tokens.get("--font-heading")).toBe("var(--font-body)");
      expect(tokens.get("--font-prose")).toMatch(/^"Source Serif 4", Georgia, serif$/);
    });

    it("draws square corners and no shadows", () => {
      for (const radius of ["--radius-sm", "--radius-md", "--radius-lg"]) expect(tokens.get(radius), radius).toBe("0");
      for (const shadow of ["--shadow-sm", "--shadow-md", "--shadow-lg"]) expect(tokens.get(shadow), shadow).toBe("none");
    });

    it("tells native controls and scrollbars which scheme to draw", () => {
      expect(tokens.get("color-scheme")).toBe(SCHEME[mode]);
    });
  });

  it("uses the pi.dev-style grounds: parchment in light, canvas in dark", () => {
    expect(modeTokens("light").get("--color-bg")).toBe("#ebe7e4");
    expect(modeTokens("light").get("--color-surface")).toBe("#f4f2f0");
    expect(modeTokens("dark").get("--color-bg")).toBe("#161d27");
    expect(modeTokens("dark").get("--color-surface")).toBe("#212730");
  });

  it("takes Paper's and High contrast's grounds from the roles in tokens.css", () => {
    expect(modeTokens("paper").get("--color-bg")).toBe("#ffffff");
    expect(modeTokens("paper").get("--color-surface")).toBe("#f4f6f8");
    expect(modeTokens("contrast").get("--color-bg")).toBe("#000000");
    expect(modeTokens("contrast").get("--color-surface")).toBe("#0f0f0f");
  });

  // Ledger v2 step 5a: every custom property the light and dark blocks both
  // define by hand (the ramps, the cost direction, the fonts) needs a value in
  // Paper and High contrast too, or the :root Industry value would show through.
  describe.each(["paper", "contrast"] as const)("%s mode completeness", (mode) => {
    const handWritten = (target: "light" | "dark") =>
      new Set(rules.filter((rule) => rule.selectors.includes(scopeOf(target))).flatMap((rule) => [...rule.declarations.keys()]).filter((name) => name.startsWith("--")));
    const own = new Set(rules.filter((rule) => rule.selectors.includes(scopeOf(mode))).flatMap((rule) => [...rule.declarations.keys()]));
    const viaTokens = new Set(roleRules.filter((rule) => rule.selectors.includes(scopeOf(mode))).flatMap((rule) => [...rule.declarations.keys()]));
    const aliasNames = new Set(
      rules
        .filter((rule) => rule.selectors.includes(scopeOf("light")) && rule.selectors.includes(scopeOf(mode)))
        .flatMap((rule) => [...rule.declarations.keys()]),
    );

    it("declares or aliases every name both the light and dark blocks declare", () => {
      const shared = [...handWritten("light")].filter((name) => handWritten("dark").has(name));
      expect(shared.length).toBeGreaterThan(30);
      const missing = shared.filter((name) => !own.has(name) && !viaTokens.has(name) && !aliasNames.has(name));
      expect(missing).toEqual([]);
    });

    // Colors a component rule reads as a stand-in (migration.md step 4) and
    // that name a ground or its text: each needs its own value per mode.
    it.each([
      "--alert-text",
      "--dialog-scrim",
      "--text-on-strong-ground",
      "--text-on-pale-ground",
      "--selection-ground",
      "--listbox-ground",
      "--listbox-alternative-ground",
      "--listbox-excluded-ground",
      "--listbox-excluded-text",
      "--severity-critical-ground",
      "--severity-high-ground",
      "--severity-medium-ground",
      "--severity-low-ground",
    ])("gives the stand-in %s a value of its own", (name) => {
      expect(own.has(name), name).toBe(true);
    });

  });

  it("patterns the series strokes in High contrast, where colors alone flatten, and leaves Paper solid", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((slot) => modeTokens("contrast").get(`--dash-series-${slot}`))).toEqual(["none", "7 4", "2 3", "none", "7 4", "2 3", "none", "7 4"]);
    for (const slot of [1, 2, 3, 4, 5, 6, 7, 8]) expect(modeTokens("paper").get(`--dash-series-${slot}`) ?? "none").toBe("none");
  });

  it("keeps the list box dark-ground rules for High contrast as for Dark", () => {
    for (const mode of ["dark", "contrast"]) {
      const rule = rules.find((one) => one.selectors.includes(`html[data-color-mode="${mode}"] .listbox`));
      expect(rule?.declarations.get("background"), mode).toBe("var(--color-surface)");
    }
  });
});

// L3: ledger component rules. They use the presence selector so they apply in
// both modes and never reach a host that does not set the attribute.
describe("ledger component rules (dense-ledger-ui.md L3)", () => {
  const ledger = (selector: string): Map<string, string> =>
    new Map(
      rules
        .filter((rule) => rule.selectors.includes(`html[data-color-mode] ${selector}`))
        .flatMap((rule) => [...rule.declarations]),
    );

  it("hides the blueprint corner marks and keeps the hairline border", () => {
    expect(ledger(".blueprint > .corner").get("display")).toBe("none");
    expect(css).toMatch(/\.blueprint\s*\{[^}]*border:\s*1px solid var\(--color-divider\)/);
  });

  it.each([".card-kicker", "h6"])(
    "sets %s as a sans uppercase 11px label with 0.12em tracking",
    (selector) => {
      const declarations = ledger(selector);
      expect(declarations.get("font-family"), selector).toBe("var(--font-body)");
      expect(declarations.get("font-size")).toBe("11px");
      expect(declarations.get("letter-spacing")).toBe("0.12em");
      expect(declarations.get("text-transform")).toBe("uppercase");
      expect(declarations.get("color")).toBe("var(--color-text-muted)");
    },
  );

  // The data components use the spec's overline: 0.08em and weight 600.
  it.each([".table th", ".stat-tile-label"])("sets %s as the sans uppercase overline with 0.08em tracking", (selector) => {
    const declarations = ledger(selector);
    expect(declarations.get("font-family"), selector).toBe("var(--font-body)");
    expect(declarations.get("font-size")).toBe("11px");
    expect(declarations.get("font-weight")).toBe("600");
    expect(declarations.get("letter-spacing")).toBe("0.08em");
    expect(declarations.get("text-transform")).toBe("uppercase");
    expect(declarations.get("color")).toBe("var(--color-text-muted)");
  });

  // Dense is 12px; Comfortable sets --density-body-size (step 9).
  it("sizes body and controls at 12px", () => {
    expect(rules.some((rule) => rule.selectors.includes("html[data-color-mode] body") && rule.declarations.get("font-size") === "var(--density-body-size, 12px)")).toBe(true);
    for (const selector of [".seg-opt", ".btn", ".input", ".filter-chip"]) {
      expect(ledger(selector).get("font-size"), selector).toBe("var(--density-body-size, 12px)");
    }
  });

  it.each([
    ["h1", "22px"],
    ["h2", "18px"],
    ["h3", "15px"],
    ["h4", "13px"],
  ])("sets %s in the heading font at %s, weight 600, no tracking", (selector, size) => {
    const declarations = ledger(selector);
    expect(declarations.get("font-size")).toBe(size);
    expect(declarations.get("font-family")).toBe("var(--font-heading)");
    expect(declarations.get("font-weight")).toBe("600");
    expect(declarations.get("letter-spacing")).toBe("0");
  });

  it.each([".table td", ".stat-tile-value", ".chart-axis-text", ".hbar-value", ".listbox-count"])(
    "gives %s sans tabular numbers",
    (selector) => {
      const declarations = ledger(selector);
      expect(declarations.get("font-family"), selector).toBe("var(--font-body)");
      expect(declarations.get("font-variant-numeric")).toBe("tabular-nums");
    },
  );

  // Dense keeps the Phase 17 tile budget; the spec's 24px figure-xl is the Comfortable size.
  it("sets KPI values at 16px", () => {
    expect(ledger(".stat-tile-value").get("font-size")).toBe("16px");
  });

  it.each([".insights-narrative", ".explanation-text", ".assumptions-list", ".dialog-body > p"])(
    "sets %s as serif prose",
    (selector) => {
      const declarations = ledger(selector);
      expect(declarations.get("font-family"), selector).toBe("var(--font-prose)");
      expect(declarations.get("font-size")).toBe("14px");
      expect(declarations.get("line-height")).toBe("1.5");
    },
  );

  // L6: dialog bodies also hold radios, checkboxes, labels and previews
  // (statement export, advice export); serif is for prose only (D3).
  it("keeps dialog controls in the body font: only the dialog's paragraphs are serif, the body just undimmed", () => {
    const body = ledger(".dialog-body");
    expect(body.has("font-family")).toBe(false);
    expect(body.get("opacity")).toBe("1");
  });

  // L6: Compare's row headers are project and repository names, set back to
  // sentence-case body text (.cost-compare-table tbody th); the ledger's
  // label rule for .table th outranks that, so it restores them.
  // L6: at 360px the tracked uppercase headers and the Details button's
  // padding pushed Compare 10px past its scroll box (density.spec.ts).
  it("tracks Compare's column headers less and slims its Details button so the table fits at 360px", () => {
    expect(ledger(".cost-compare-table thead th").get("letter-spacing")).toBe("0.06em");
    expect(ledger(".cost-details-button").get("padding-inline")).toBe("6px");
  });

  it.each([".cost-compare-table tbody th", ".cost-compare-table tfoot th"])("keeps %s as body text, not a label", (selector) => {
    const declarations = ledger(selector);
    expect(declarations.get("text-transform"), selector).toBe("none");
    expect(declarations.get("letter-spacing")).toBe("normal");
    expect(declarations.get("color")).toBe("var(--color-text)");
    expect(declarations.get("font-size")).toBe("12px");
  });

  it("keeps the KPI footnote sans 11px muted", () => {
    const declarations = ledger(".stat-tiles-footnote");
    expect(declarations.get("font-family")).toBe("var(--font-body)");
    expect(declarations.get("font-size")).toBe("11px");
    expect(declarations.get("color")).toBe("var(--color-text-muted)");
  });

  // Each axis of a layer is its own gradient: 20px fine and 100px major cells.
  it("draws the graph-paper grid on body only, as fine and major layers", () => {
    const body = rules.find((rule) => rule.selectors.includes("html[data-color-mode] body"))!.declarations;
    expect(body.get("background-image")?.match(/linear-gradient/g)).toHaveLength(4);
    expect(body.get("background-size")).toBe("20px 20px, 20px 20px, 100px 100px, 100px 100px");
    const others = rules.filter((rule) => !rule.selectors.includes("html[data-color-mode] body"));
    for (const rule of others) expect(rule.declarations.get("background-image") ?? "", rule.selectors.join()).not.toMatch(/linear-gradient/);
  });

  it.each([".blueprint", ".card", ".audit-section", ".table-scroll"])(
    "keeps the grid out of %s with an opaque ground",
    (selector) => {
      expect(ledger(selector).get("background")).toBe("var(--color-bg)");
    },
  );

  it("keeps the grid out of .stat-tile with its surface ground", () => {
    expect(rules.find((rule) => rule.selectors.includes(".stat-tile"))?.declarations.get("background")).toBe("var(--color-surface)");
  });

  it("keeps selected controls an accent fill with ground-coloured text", () => {
    expect(css).toMatch(/\.seg-opt:has\(input:checked\)\s*\{[^}]*background:\s*var\(--color-accent-fill\);\s*color:\s*var\(--color-on-accent\)/);
  });

  // Density budgets measured with IBM Plex Sans (Dashboard <= 1480px, KPI tiles
  // <= 80px, Learn turns table without sideways scroll at 1440).
  it("tightens tiles, panels, tables and the turns table to hold the density budgets", () => {
    expect(ledger(".stat-tile").get("padding")).toBe("3px 6px");
    expect(ledger(".stat-tile-note").get("line-height")).toBe("1.1");
    expect(ledger(".audit-section").get("padding")).toBe("6px");
    expect(ledger(".seg-opt").get("padding-inline")).toBe("7px");
    expect(ledger(".table").get("font-size")).toBe("var(--density-body-size, 12px)");
    expect(ledger(".turns-table td").get("padding")).toBe("4px");
    expect(ledger(".turns-table th").get("font-size")).toBe("11px");
    expect(ledger(".turns-table th").get("letter-spacing")).toBe("0.02em");
  });

  // IBM Plex Sans is bundled at 400, 500 and 600 only (fonts.ts): a 700 would
  // be snapped by the browser, so the ledger asks for the real weights.
  it.each(MODES)("%s mode: heading weights ask for a bundled IBM Plex Sans weight", (mode) => {
    expect(modeTokens(mode).get("--font-heading-weight")).toBe("600");
    for (const heading of ["h1", "h2", "h3", "h4"]) {
      expect(ledger(heading).get("font-weight") ?? ledger("h1,h2,h3,h4").get("font-weight"), heading).toBe("600");
    }
    expect(ledger(".stat-tile-value").get("font-weight")).toBe("500");
  });

  it("tightens the Tokens by model bars so the Dashboard clears its height limit", () => {
    expect(ledger(".hbar-row").get("line-height")).toBe("1.3");
    expect(ledger(".hbar-row").get("padding")).toBe("2px 4px");
    // Interactive rows stay 24px targets (WCAG 2.5.8) once the gap is gone.
    expect(ledger(".hbar-row").get("min-height")).toBe("24px");
    expect(ledger(".hbars").get("gap")).toBe("0");
  });

  it("uses the mono token, not bare monospace, outside :root's fallback", () => {
    const bare = rules.flatMap((rule) =>
      [...rule.declarations].filter(([property, value]) => property === "font-family" && /(^|[\s,])monospace$/.test(value) && !value.startsWith("var(")).map(() => rule.selectors.join(",")),
    );
    expect(bare).toEqual([]);
  });
});

// WCAG 1.4.11: the boundary that identifies a control needs 3:1. The ledger's
// hairline divider is ~1.3:1, so fields, buttons, segmented controls and chips
// take --color-control-border (declared in the ledger modes only; the
// fallback keeps the VS Code webview and MCP views on the divider).
describe("ledger control boundaries reach 3:1 (dense-ledger-ui.md L4)", () => {
  it.each(MODES)("%s mode: --color-control-border reaches 3:1 on the ground and on surfaces", (mode) => {
    const tokens = modeTokens(mode);
    const vars = Object.fromEntries(tokens);
    const border = resolveCssColor(tokens.get("--color-control-border")!, { vars });
    for (const ground of ["--color-bg", "--color-surface"]) {
      const ratio = contrastRatio(border, resolveCssColor(tokens.get(ground)!, { vars }));
      expect(ratio, `${mode} ${ground}`).toBeGreaterThanOrEqual(3);
    }
  });

  // Step 7 moved .btn, .seg and .input to --color-border-strong, which every
  // adapter maps (theme-*-adapter.test.ts) and which is 3:1 in all four modes.
  it.each([".btn", ".seg", ".input"])("%s draws its border with --color-border-strong", (selector) => {
    const declarations = rules.filter((rule) => rule.selectors.includes(selector)).flatMap((rule) => [...rule.declarations]);
    const border = declarations.filter(([name]) => name === "border" || name === "border-color").map(([, value]) => value);
    expect(border.at(-1), selector).toContain("var(--color-border-strong)");
  });

  it.each([".filter-chip"])("%s draws its border with --color-control-border, falling back to the divider", (selector) => {
    const declarations = rules.filter((rule) => rule.selectors.includes(selector)).flatMap((rule) => [...rule.declarations]);
    const border = declarations.filter(([name]) => name === "border" || name === "border-color").map(([, value]) => value);
    expect(border.at(-1), selector).toContain("var(--color-control-border, var(--color-divider))");
  });
});
