// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseRules } from "../../test-support/css-rules.js";
import { themeCss } from "../../test-support/theme-css.js";

// Class contract with bundle.css (Drawer): .drawer, .drawer-head, .drawer-body
// and .drawer-foot keep their names. The spec's .drawer-frame scrim is left out
// (the side drawer is not modal, owner decision 2026-12-12). The inline
// placement keeps its own rules, which are not the spec's.
const noComments = themeCss.replace(/\/\*[\s\S]*?\*\//g, "");
// The flat reader would merge a rule inside @media into the base rule, so the
// media blocks are read apart (see "is full width below 720px").
const rules = parseRules(noComments.replace(/@media[^{]*\{[^{}]*\{[^{}]*\}\s*\}/g, ""));
const declarationsOf = (selector: string): Record<string, string> =>
  Object.fromEntries(rules.filter((rule) => rule.selectors.includes(selector)).flatMap((rule) => rule.declarations));
const rulesFor = (selector: string) => rules.filter((rule) => rule.selectors.includes(selector));

describe("Drawer rules in theme.css, side placement", () => {
  it("has no scrim: the page behind stays usable (owner decision 2026-12-12)", () => {
    expect(declarationsOf(".drawer-backdrop")).toEqual({});
    expect(declarationsOf(".drawer--side").background).not.toMatch(/scrim/);
  });

  it(".drawer--side is fixed to the right edge, below dialogs", () => {
    expect(declarationsOf(".drawer--side")).toMatchObject({ position: "fixed", top: "0", right: "0", bottom: "0", "z-index": "20" });
    expect(Number(declarationsOf(".dialog-backdrop")["z-index"])).toBeGreaterThan(20);
  });

  it(".drawer--side is --size-drawer wide on the overlay ground with a strong edge and the overlay shadow", () => {
    expect(declarationsOf(".drawer--side")).toMatchObject({
      width: "min(var(--size-drawer), 100%)",
      display: "flex",
      "flex-direction": "column",
      background: "var(--color-surface-overlay)",
      "border-left": "1px solid var(--color-border-strong)",
      "box-shadow": "var(--shadow-overlay)",
    });
  });

  it("is full width below 720px", () => {
    const start = themeCss.indexOf("@media (max-width: 719px)");
    expect(start).toBeGreaterThan(-1);
    const block = themeCss.slice(start, themeCss.indexOf("}\n", themeCss.indexOf(".drawer--side", start)) + 2);
    expect(block).toMatch(/\.drawer--side\s*\{[^}]*width:\s*100%/);
  });

  it("the head and the foot are fixed and the body scrolls", () => {
    expect(declarationsOf(".drawer--side .drawer-head")).toMatchObject({ "border-bottom": "1px solid var(--color-border)", "flex-shrink": "0" });
    expect(declarationsOf(".drawer--side .drawer-foot")).toMatchObject({ "border-top": "1px solid var(--color-border)", "justify-content": "flex-end", "flex-shrink": "0" });
    expect(declarationsOf(".drawer--side .drawer-body")).toMatchObject({ flex: "1 1 auto", "overflow-y": "auto", "min-height": "0" });
  });

  it("head, body and foot pad by the spec's --space-6 and --space-8", () => {
    for (const selector of [".drawer--side .drawer-head", ".drawer--side .drawer-body", ".drawer--side .drawer-foot"]) {
      expect(declarationsOf(selector).padding, selector).toBe("var(--space-6) var(--space-8)");
    }
  });

  it("is never transparent", () => {
    const grounds = rulesFor(".drawer--side").flatMap((rule) => rule.declarations.filter(([name]) => name === "background"));
    for (const [, value] of grounds) expect(value).not.toMatch(/transparent|none|rgba?\(/);
  });

  it("stays square", () => {
    expect(declarationsOf(".drawer--side")["border-radius"] ?? "0").toBe("0");
  });
});

describe("Drawer rules in theme.css, inline placement", () => {
  it("keeps the layout it had: a bordered block below the table, 6px padding, 4px gap", () => {
    expect(declarationsOf(".drawer--inline")).toMatchObject({
      display: "flex",
      "flex-direction": "column",
      gap: "var(--space-2)",
      padding: "var(--space-3)",
      "margin-top": "var(--space-3)",
      border: "1px solid var(--color-accent)",
    });
  });

  it("does not take the side placement's fixed position, width or overlay ground", () => {
    const inline = declarationsOf(".drawer--inline");
    expect(inline).not.toHaveProperty("position");
    expect(inline).not.toHaveProperty("width");
    expect(inline.background).not.toBe("var(--color-surface-overlay)");
  });

  it("the side placement's head, body and foot rules never reach the inline drawer", () => {
    for (const selector of [".drawer-head", ".drawer-body", ".drawer-foot"]) expect(Object.keys(declarationsOf(selector)), selector).toEqual([]);
  });

  it("the shared .drawer rule holds nothing that only one placement owns", () => {
    expect(Object.keys(declarationsOf(".drawer"))).toEqual([]);
  });

  it("the head and title keep their layout and size", () => {
    expect(declarationsOf(".drawer--inline .drawer-head")).toMatchObject({ display: "flex", "align-items": "center", "justify-content": "space-between", gap: "var(--space-2)" });
    expect(declarationsOf(".drawer-title")).toMatchObject({ "font-size": "16px", margin: "0" });
  });
});
