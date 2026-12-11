// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildComposition } from "../lib/prompt-composition.js";
import { parseSystemPrompt } from "../lib/system-prompt-parser.js";
import { computePartSizes } from "../lib/system-prompt-part-sizes.js";
import { CompositionBar } from "./CompositionBar.js";

const TEXT =
  "<securityRequirements>" + "a".repeat(400) + "</securityRequirements>\n" +
  "<toolUseInstructions>" + "b".repeat(1200) + "</toolUseInstructions>";

function entries(known = true) {
  const { root, malformed } = parseSystemPrompt(TEXT);
  return buildComposition(root, malformed, known ? computePartSizes(root) : null);
}

function renderBar(props: Partial<React.ComponentProps<typeof CompositionBar>> = {}) {
  return render(<CompositionBar entries={entries()} selected={null} onSelect={() => {}} {...props} />);
}

describe("CompositionBar", () => {
  it("has one segment and one chip per category, each named with its category and share", () => {
    renderBar();

    const bar = screen.getByRole("group", { name: "Composition by category" });
    const chips = screen.getByRole("group", { name: "Filter by category" });
    expect(within(bar).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      expect.stringMatching(/^Identity and policy, about [\d,]+ tokens, \d+\.\d%$/),
      expect.stringMatching(/^Tools, about [\d,]+ tokens, \d+\.\d%$/),
    ]);
    expect(within(chips).getAllByRole("button")).toHaveLength(3); // All parts + two categories
  });

  it("sizes each segment by its tokens", () => {
    renderBar();

    const [identity, tools] = within(screen.getByRole("group", { name: "Composition by category" })).getAllByRole("button");
    const e = entries();
    expect(identity.style.flex).toBe(`${e[0].tokens} 1 0px`);
    expect(tools.style.flex).toBe(`${e[1].tokens} 1 0px`);
  });

  it("paints a segment and a swatch with the category token, and a visible share as its text label", () => {
    renderBar();

    const [identity] = within(screen.getByRole("group", { name: "Composition by category" })).getAllByRole("button");
    expect(identity.style.background).toBe("var(--color-prompt-identity, #6250d6)");
    expect(identity).toHaveTextContent(/^\d+\.\d%$/);
    expect(identity.style.color).toMatch(/^(#000000|#ffffff|rgb)/i);
  });

  // The VS Code webview declares the roles on <body> (theme-vscode.css), not
  // on <html>: the label must follow the value the segment is painted with.
  it("follows a category token the webview declares on the body when it picks a label color", () => {
    const body = document.body;
    try {
      body.style.setProperty("--color-prompt-identity", "#9085e9");
      renderBar();
      const [identity] = within(screen.getByRole("group", { name: "Composition by category" })).getAllByRole("button");
      expect(identity!.style.color).toBe("rgb(0, 0, 0)");
    } finally {
      body.style.removeProperty("--color-prompt-identity");
    }
  });

  it("states that token counts are estimates", () => {
    renderBar();

    expect(screen.getByText(/estimates from text length/i)).toBeInTheDocument();
  });

  it("shows tokens and share on each chip", () => {
    renderBar();

    const chips = screen.getByRole("group", { name: "Filter by category" });
    expect(within(chips).getByRole("button", { name: /Tools/ })).toHaveTextContent(/Tools\s*[\d,]+ · \d+\.\d%/);
  });

  it("makes the chips toggle buttons: All parts when nothing is selected", () => {
    renderBar();

    const chips = within(screen.getByRole("group", { name: "Filter by category" })).getAllByRole("button");
    expect(chips.map((chip) => chip.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
  });

  it("presses the selected category's chip and segment and dims the other segments", () => {
    renderBar({ selected: "tools" });

    const chips = within(screen.getByRole("group", { name: "Filter by category" })).getAllByRole("button");
    expect(chips.map((chip) => chip.getAttribute("aria-pressed"))).toEqual(["false", "false", "true"]);
    const [identity, tools] = within(screen.getByRole("group", { name: "Composition by category" })).getAllByRole("button");
    expect(identity).toHaveClass("is-dimmed");
    expect(identity).toHaveAttribute("aria-pressed", "false");
    expect(tools).not.toHaveClass("is-dimmed");
    expect(tools).toHaveAttribute("aria-pressed", "true");
  });

  it("selects a category from a segment or a chip, and clears it from the pressed one or All parts", () => {
    const onSelect = vi.fn();
    renderBar({ onSelect });
    const bar = within(screen.getByRole("group", { name: "Composition by category" }));
    const chips = within(screen.getByRole("group", { name: "Filter by category" }));

    fireEvent.click(bar.getAllByRole("button")[1]);
    fireEvent.click(chips.getByRole("button", { name: /Identity/ }));
    expect(onSelect.mock.calls).toEqual([["tools"], ["identity"]]);

    onSelect.mockClear();
    renderBar({ onSelect, selected: "tools" });
    const second = within(screen.getAllByRole("group", { name: "Filter by category" })[1]);
    fireEvent.click(second.getByRole("button", { name: /Tools/ }));
    fireEvent.click(second.getByRole("button", { name: "All parts" }));
    expect(onSelect.mock.calls).toEqual([[null], [null]]);
  });

  it("reads sizes as unknown, never 0, and draws no sized segments", () => {
    renderBar({ entries: entries(false) });

    expect(screen.getAllByText("unknown")).toHaveLength(2);
    expect(screen.getByText(/sizes unknown/i)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Composition by category" })).not.toBeInTheDocument();
    expect(screen.queryByText(/0\.0%|\b0%/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tools, size unknown" })).toBeInTheDocument();
  });
});
