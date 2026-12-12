// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseRules } from "../test-support/css-rules.js";
import { declarationsOf, themeCss } from "../test-support/theme-css.js";
import { SCRUBBER_STRIP_HEIGHT } from "./TimelineScrubber.js";

// Class contract with bundle.css (TimelineScrubber): .scrubber, .scrubber-head,
// .scrubber-track, .scrubber-turn (with [aria-current="true"], .is-unknown and
// .is-compaction) and .scrubber-nav keep their names and read roles only. The
// spec's .chart-kicker is .scrubber-kicker here. Deviations, by owner decision
// 2026-12-12: every turn stays visible (no 6px minimum width), the gap goes
// to 0 in a long session (.scrubber-track--tight), and the unknown column's
// edge is an inset shadow, so it takes no width from a 1px column.

const tokensJson = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../ui-kit/src/tokens/tokens.json"), "utf-8")) as unknown;

function tokenValue(name: string): string | undefined {
  const found: string[] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object") {
      const record = node as Record<string, unknown>;
      if (record.name === name && typeof record.value === "string") found.push(record.value);
      Object.values(record).forEach(walk);
    }
  };
  walk(tokensJson);
  return found[0];
}

const scrubberRules = parseRules(themeCss).filter((rule) => rule.selectors.some((selector) => selector.includes("scrubber")));

describe("TimelineScrubber rules in theme.css", () => {
  it("frames a column of head, track and nav", () => {
    expect(declarationsOf(".scrubber")).toMatchObject({ display: "flex", "flex-direction": "column", gap: "var(--space-3)", padding: "var(--space-3)" });
    expect(declarationsOf(".scrubber-head")).toMatchObject({ display: "flex", "justify-content": "space-between", "font-size": "12px" });
    expect(declarationsOf(".scrubber-nav")).toMatchObject({ display: "flex", gap: "var(--space-2)", "align-items": "center" });
  });

  it("writes the kicker as the spec's overline and the hint muted", () => {
    expect(declarationsOf(".scrubber-kicker")).toMatchObject({
      font: "600 11px/16px var(--font-body)",
      "letter-spacing": "0.08em",
      "text-transform": "uppercase",
      color: "var(--color-text-muted)",
    });
    expect(declarationsOf(".scrubber-hint")).toMatchObject({ color: "var(--color-text-muted)", "font-size": "11px" });
  });

  it("draws the track --size-scrubber tall on a strong baseline, columns 2px apart", () => {
    expect(declarationsOf(".scrubber-track")).toMatchObject({
      display: "flex",
      "align-items": "flex-end",
      gap: "var(--space-1)",
      height: "var(--size-scrubber)",
      // The baseline sits under the 32px of columns, not inside them.
      "box-sizing": "content-box",
      "border-bottom": "1px solid var(--color-border-strong)",
      cursor: "pointer",
      // A horizontal drag scrubs; a vertical one still scrolls the page.
      "touch-action": "pan-y",
    });
    expect(tokenValue("space-1")).toBe("2px");
  });

  it("drops the gap in a long session", () => {
    expect(declarationsOf(".scrubber-track--tight")).toMatchObject({ gap: "0" });
  });

  it("keeps the component's strip height equal to the size-scrubber token", () => {
    expect(tokenValue("size-scrubber")).toBe(`${SCRUBBER_STRIP_HEIGHT}px`);
  });

  it("shares the width among the columns, which draw in the accent role", () => {
    expect(declarationsOf(".scrubber-turn")).toMatchObject({
      flex: "1 1 0",
      "min-width": "0",
      "box-sizing": "border-box",
      background: "var(--color-accent)",
    });
  });

  it("draws the current turn in the accent fill with a focus-style ring", () => {
    expect(declarationsOf('.scrubber-turn[aria-current="true"]')).toMatchObject({
      background: "var(--color-accent-fill)",
      outline: "2px solid var(--color-focus)",
      "outline-offset": "2px",
    });
  });

  it("hatches an unknown turn in the cost-unknown role, with an edge that takes no width", () => {
    expect(declarationsOf(".scrubber-turn.is-unknown")).toMatchObject({
      background: "repeating-linear-gradient(135deg, var(--color-cost-unknown) 0 2px, transparent 2px 6px)",
      "box-shadow": "inset 0 0 0 1px var(--color-cost-unknown)",
    });
    // A 1px column would be all edge: the hatch alone draws it there.
    expect(declarationsOf(".scrubber-track--tight .scrubber-turn.is-unknown")).toMatchObject({ "box-shadow": "none" });
  });

  it("caps a compaction turn in the text color, keeping the accent fill", () => {
    expect(declarationsOf(".scrubber-turn.is-compaction")).toMatchObject({ "border-top": "4px solid var(--color-text)" });
    expect(declarationsOf(".scrubber-turn.is-compaction").background).toBeUndefined();
  });

  it("rings the focused slider outside the current turn's ring", () => {
    expect(declarationsOf(".scrubber-track:focus-visible")).toMatchObject({ outline: "2px solid var(--color-focus)", "outline-offset": "4px" });
  });

  it("names no literal color and no stand-in property", () => {
    for (const rule of scrubberRules) {
      for (const [name, value] of rule.declarations) {
        expect(name.startsWith("--"), `${rule.selectors.join(", ")} defines ${name}`).toBe(false);
        expect(value, `${rule.selectors.join(", ")} ${name}`).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|color-mix\(/i);
      }
    }
    expect(scrubberRules.length).toBeGreaterThan(8);
  });
});
