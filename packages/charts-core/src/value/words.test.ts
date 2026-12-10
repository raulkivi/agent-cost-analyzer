// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { coverageText, PARTLY_KNOWN_TEXT, UNKNOWN_TEXT } from "./words.js";

describe("the words for missing data", () => {
  it("says unknown, never N/A, a dash or 0", () => {
    expect(UNKNOWN_TEXT).toBe("unknown");
    expect(PARTLY_KNOWN_TEXT).toBe("partly known");
  });

  it.each([
    [{ known: 21, total: 23 }, "turn", "21 of 23 turns known"],
    [{ known: 0, total: 3 }, "turn", "0 of 3 turns known"],
    [{ known: 0, total: 1 }, "turn", "0 of 1 turn known"],
    [{ known: 2, total: 2 }, "turn", "all 2 turns known"],
    [{ known: 1, total: 1 }, "turn", "1 turn known"],
    [{ known: 0, total: 0 }, "turn", "no turns"],
    [{ known: 3, total: 5 }, "day", "3 of 5 days known"],
  ])("writes %o in %s as %j", (coverage, noun, text) => {
    expect(coverageText(coverage, noun)).toBe(text);
  });

  it("counts turns by default", () => {
    expect(coverageText({ known: 1, total: 2 })).toBe("1 of 2 turns known");
  });
});
