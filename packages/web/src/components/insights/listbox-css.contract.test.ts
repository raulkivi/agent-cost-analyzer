// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseRules } from "../../test-support/css-rules.js";

// Ledger v2 step 10, ListBox: non-color cues on top of the app's own grounds.
// Owner decision 2026-12-12: the grounds, text colors and row height stay.
const srcDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const rules = parseRules(readFileSync(path.join(srcDir, "theme.css"), "utf-8"));

function declared(selector: string): Map<string, string> {
  return new Map(rules.filter((rule) => rule.selectors.includes(selector)).flatMap((rule) => rule.declarations));
}

describe("ListBox CSS contract", () => {
  it("draws the filled mark in the row's own text color", () => {
    const mark = declared(".listbox-mark--filled");
    expect(mark.get("background")).toBe("currentColor");
  });

  it("draws the hollow mark as a currentColor outline", () => {
    expect(declared(".listbox-mark--hollow").get("border")).toBe("2px solid currentColor");
  });

  it("gives every mark the same fixed square so the labels line up", () => {
    const mark = declared(".listbox-mark");
    expect(mark.get("width")).toBe("8px");
    expect(mark.get("height")).toBe("8px");
    expect(mark.get("flex")).toBe("none");
    expect(mark.get("box-sizing")).toBe("border-box");
  });

  it("strikes the excluded label through", () => {
    expect(declared(".listbox-value--excluded .listbox-label").get("text-decoration")).toBe("line-through");
  });

  it("keeps the grounds and text colors on the same roles", () => {
    expect(declared(".listbox-value--selected").get("background")).toBe("var(--color-selection-ground)");
    expect(declared(".listbox-value--selected").get("color")).toBe("var(--color-on-severity-strong)");
    expect(declared(".listbox-value--possible").get("background")).toBe("var(--color-listbox-ground)");
    expect(declared(".listbox-value--alternative").get("background")).toBe("var(--color-surface-alternative)");
    expect(declared(".listbox-value--excluded").get("background")).toBe("var(--color-surface-excluded)");
    expect(declared(".listbox-value--excluded").get("color")).toBe("var(--color-on-surface-excluded)");
  });

  it("keeps the dense row height", () => {
    expect(declared(".listbox-value").get("min-height")).toBe("24px");
  });
});
