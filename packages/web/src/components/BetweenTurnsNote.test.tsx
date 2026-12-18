// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BetweenTurnsNote } from "./BetweenTurnsNote.js";

describe("BetweenTurnsNote", () => {
  it("names the amount and the data's own reason", () => {
    render(<BetweenTurnsNote spend={{ aiCredits: 2, sessionTotalAiCredits: 5, reason: "Background runs kept working." }} />);
    expect(screen.getByRole("note")).toHaveTextContent("2.00 AI Credits between turns. Background runs kept working.");
  });
});
