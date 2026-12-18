// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { SessionHead } from "./SessionHead.js";

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: "s1",
    mode: "learn",
    title: "A scenario",
    model: "claude-sonnet-5.5",
    turns: [],
    turnCount: 0,
    costAiCredits: { known: false, reason: "n/a" },
    usageDataAvailable: true,
    ...overrides,
  };
}

describe("SessionHead", () => {
  it("shows a Claude Code tag with its explanation for a scenario limited to that harness", () => {
    render(<SessionHead session={makeSession({ onlyHarness: "claude-code" })} simulated creditsKnown={false} />);
    const tag = screen.getByTitle("Applies to Claude Code only");
    expect(tag).toHaveTextContent("Claude Code");
    expect(tag).toHaveClass("tag");
  });

  it("shows no harness tag for a scenario that applies to several", () => {
    render(<SessionHead session={makeSession()} simulated creditsKnown={false} />);
    expect(screen.queryByTitle(/Applies to/)).toBeNull();
  });
});
