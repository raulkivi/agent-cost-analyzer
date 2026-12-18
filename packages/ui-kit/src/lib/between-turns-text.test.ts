// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { betweenTurnsNote, betweenTurnsAmountText } from "./between-turns-text.js";

describe("between-turns text", () => {
  it("formats the amount with the AI Credits rule: 2 decimal places", () => {
    expect(betweenTurnsAmountText(2)).toBe("2.00");
    expect(betweenTurnsAmountText(0.004)).toBe("0.00");
    expect(betweenTurnsAmountText(309.106228)).toBe("309.11");
  });

  it("joins the amount and the data's own reason, inventing no wording of its own for the reason", () => {
    expect(betweenTurnsNote({ aiCredits: 2, reason: "Background runs kept working." })).toBe(
      "2.00 AI Credits between turns. Background runs kept working.",
    );
  });
});
