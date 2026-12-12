// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ClientNav } from "./ClientNav.js";
import { declarationsOf } from "../../test-support/theme-css.js";

// Class contract with bundle.css (Tabs). The horizontal row (.tabs/.tab/.tab-count)
// is rendered by ui/Tabs.tsx (the right-hand pane); the Dashboard and center
// view switches adopt it in later tasks. This vertical Connect-an-agent list
// (.mcp-tab, a side rail the horizontal spec does not cover) is the other
// tablist: the state attributes the spec relies on are asserted on it, and the
// rules are asserted here once for both.
describe("Tabs class contract", () => {
  it("exposes a tablist whose selected tab is the only one in the tab order", async () => {
    const onSelect = vi.fn();
    render(<ClientNav selected="claude-code" onSelect={onSelect} asSelect={false} idBase="t" panelId="p" />);
    const tablist = screen.getByRole("tablist", { name: "Agent" });
    const tabs = screen.getAllByRole("tab");
    expect(tablist).toContainElement(tabs[0] ?? null);
    const selected = tabs.filter((tab) => tab.getAttribute("aria-selected") === "true");
    expect(selected).toHaveLength(1);
    expect(tabs.filter((tab) => tab.tabIndex === 0)).toEqual(selected);
    selected[0]?.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it(".tabs is a scrolling row with a hairline underline", () => {
    expect(declarationsOf(".tabs")).toMatchObject({
      display: "flex",
      gap: "var(--space-8)",
      "border-bottom": "1px solid var(--color-border)",
      "overflow-x": "auto",
    });
  });

  it("Comfortable takes the spec's taller tab and 15px label", () => {
    expect(declarationsOf('html[data-density="comfortable"] .tab')).toMatchObject({
      "min-height": "var(--size-row-comfortable, 36px)",
      "font-size": "15px",
    });
  });

  it("the focus ring is the focus role, drawn inside the tab so the scrolling row does not clip it", () => {
    expect(declarationsOf(".tab:focus-visible")).toMatchObject({
      outline: "2px solid var(--color-focus)",
      "outline-offset": "-2px",
    });
  });

  it(".tab is muted until hovered, then the selected one is text, 600 and underlined in the accent", () => {
    expect(declarationsOf(".tab")).toMatchObject({
      "min-height": "var(--size-row, 28px)",
      padding: "0 var(--space-1)",
      "font-size": "13px",
      color: "var(--color-text-muted)",
      "border-bottom": "2px solid transparent",
      "margin-bottom": "-1px",
      "white-space": "nowrap",
      "flex-shrink": "0",
    });
    expect(declarationsOf(".tab:hover")).toMatchObject({ color: "var(--color-text)", "border-bottom-color": "var(--color-border-strong)" });
    expect(declarationsOf('.tab[aria-selected="true"]')).toMatchObject({
      color: "var(--color-text)",
      "border-bottom-color": "var(--color-accent)",
      "font-weight": "600",
    });
    expect(declarationsOf(".tab-count")).toMatchObject({ "font-variant-numeric": "tabular-nums", color: "var(--color-text-muted)" });
  });
});
