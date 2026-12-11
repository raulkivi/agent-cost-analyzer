// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { popoverAlignment } from "./popover-align.js";

describe("popoverAlignment", () => {
  it("aligns to the button's right edge when the panel fits to its left", () => {
    expect(popoverAlignment({ buttonRight: 1432, panelWidth: 180 })).toBe("right");
  });

  it("aligns to the button's left edge when a right-aligned panel would start left of the viewport", () => {
    expect(popoverAlignment({ buttonRight: 79, panelWidth: 180 })).toBe("left");
  });

  it("prefers right when both fit", () => {
    expect(popoverAlignment({ buttonRight: 470, panelWidth: 180 })).toBe("right");
  });

  it("falls back to left when neither fits", () => {
    expect(popoverAlignment({ buttonRight: 90, panelWidth: 300 })).toBe("left");
  });
});
