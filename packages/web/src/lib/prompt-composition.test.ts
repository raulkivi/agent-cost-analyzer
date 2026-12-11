// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { buildComposition } from "./prompt-composition.js";
import { parseSystemPrompt } from "./system-prompt-parser.js";
import { computePartSizes } from "./system-prompt-part-sizes.js";

const TEXT =
  "<securityRequirements>" + "a".repeat(400) + "</securityRequirements>\n" +
  "<toolUseInstructions>" + "b".repeat(1200) + "</toolUseInstructions>\n" +
  "<toolSearchInstructions>" + "c".repeat(400) + "</toolSearchInstructions>";

function entries(text = TEXT, withSizes = true) {
  const { root, malformed } = parseSystemPrompt(text);
  return buildComposition(root, malformed, withSizes ? computePartSizes(root) : null);
}

describe("buildComposition", () => {
  it("sums the top-level parts of each category, in palette order, and leaves out empty categories", () => {
    const result = entries();

    expect(result.map((entry) => entry.id)).toEqual(["identity", "tools"]);
    expect(result[0].label).toBe("Identity and policy");
  });

  it("gives tokens and shares that add up to exactly 100.0%", () => {
    const result = entries();

    expect(result.reduce((sum, entry) => sum + entry.shareTenths!, 0)).toBe(1000);
    expect(result.reduce((sum, entry) => sum + entry.tokens!, 0)).toBe(computePartSizes(parseSystemPrompt(TEXT).root).estimatedTotalTokens);
  });

  it("describes each entry for assistive technology with its category and share", () => {
    const [identity] = entries();

    expect(identity.description).toMatch(/^Identity and policy, about [\d,]+ tokens, \d+\.\d%$/);
  });

  it("reads tokens and share as unknown, never 0, when sizes are unavailable", () => {
    const result = entries(TEXT, false);

    expect(result.map((entry) => entry.id)).toEqual(["identity", "tools"]);
    for (const entry of result) {
      expect(entry.tokens).toBeNull();
      expect(entry.shareTenths).toBeNull();
      expect(entry.description).toBe(`${entry.label}, size unknown`);
    }
  });

  it("has no entries for a prompt with no parts", () => {
    expect(entries("   ")).toEqual([]);
  });
});
