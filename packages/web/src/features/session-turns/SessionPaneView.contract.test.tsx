// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../test-support/axe.js";
import { SessionPaneView, type SessionPaneViewProps } from "./SessionPaneView.js";

// Ledger v2 step 10, Tabs: the right-hand pane's view switch is a tablist, not
// a radio group, and its content is the one tabpanel the tabs control.
const props = (overrides: Partial<SessionPaneViewProps> = {}): SessionPaneViewProps => ({
  mode: "analyze",
  pane: "explanation",
  onPaneChange: vi.fn(),
  vendorsTab: false,
  session: null,
  turn: null,
  toolCallsAvailable: true,
  onOpenInspector: vi.fn(),
  ...overrides,
});

describe("SessionPaneView tabs", () => {
  it("Analyze: a tablist of Explanation, System prompt and Tools, and no radio group", () => {
    render(<SessionPaneView {...props()} />);
    const list = screen.getByRole("tablist", { name: "Right column views" });
    expect(within(list).getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Explanation", "System prompt", "Tools"]);
    expect(screen.getByRole("tab", { name: "Explanation" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(screen.queryAllByRole("radiogroup")).toHaveLength(0);
  });

  it.each([["system-prompt", "System prompt"], ["tools", "Tools"]] as const)("Analyze: the %s pane selects its tab", (pane, name) => {
    render(<SessionPaneView {...props({ pane })} />);
    expect(screen.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Explanation" })).toHaveAttribute("aria-selected", "false");
  });

  it("the content is one tabpanel named by the selected tab, and every tab controls it", () => {
    render(<SessionPaneView {...props({ pane: "tools" })} />);
    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveAccessibleName("Tools");
    expect(panel).toHaveClass("mt-2");
    for (const tab of screen.getAllByRole("tab")) expect(tab).toHaveAttribute("aria-controls", panel.id);
  });

  it("choosing a tab reports its pane", async () => {
    const onPaneChange = vi.fn();
    render(<SessionPaneView {...props({ onPaneChange })} />);
    await userEvent.click(screen.getByRole("tab", { name: "System prompt" }));
    expect(onPaneChange).toHaveBeenCalledWith("system-prompt");
  });

  it("Learn with the vendors tab: a tablist of Explanation and Vendors, and no radio group", () => {
    render(<SessionPaneView {...props({ mode: "learn", vendorsTab: true, pane: "vendors", vendors: <p>vendor list</p> })} />);
    const list = screen.getByRole("tablist", { name: "Right column views" });
    expect(within(list).getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Explanation", "Vendors"]);
    expect(screen.getByRole("tab", { name: "Vendors" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("vendor list");
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  it("Learn without the vendors tab: the plain heading, no tablist, no tabpanel", () => {
    render(<SessionPaneView {...props({ mode: "learn", vendorsTab: false })} />);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("tabpanel")).toBeNull();
    expect(screen.getByRole("heading", { name: "Explanation" })).toBeInTheDocument();
  });

  it("two panes on one page keep their ids apart", () => {
    render(<><SessionPaneView {...props()} /><SessionPaneView {...props()} /></>);
    const ids = screen.getAllByRole("tab").map((tab) => tab.id);
    expect(new Set(ids).size).toBe(6);
  });

  it.each([["analyze", "explanation"], ["analyze", "system-prompt"], ["analyze", "tools"], ["learn", "vendors"]] as const)("%s / %s has no axe violations", async (mode, pane) => {
    const { container } = render(<SessionPaneView {...props({ mode, pane, vendorsTab: mode === "learn", vendors: <p>vendor list</p> })} />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
