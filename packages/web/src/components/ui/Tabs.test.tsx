// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Tabs, tabPanelProps } from "./Tabs.js";

const TABS = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Beta", count: 7 },
  { value: "c", label: "Gamma" },
] as const;

function Harness({ onChange, activation }: { onChange?(value: string): void; activation?: "automatic" | "manual" }) {
  const [value, setValue] = useState("a");
  return (
    <>
      <Tabs idBase="t" label="Views" tabs={TABS} value={value} activation={activation} onChange={(next) => { setValue(next); onChange?.(next); }} />
      <div {...tabPanelProps("t", value)}>panel {value}</div>
    </>
  );
}

describe("Tabs", () => {
  it("renders a named tablist of tab buttons with one selected", () => {
    render(<Harness />);
    expect(screen.getByRole("tablist", { name: "Views" })).toHaveClass("tabs");
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Alpha", "Beta7", "Gamma"]);
    expect(tabs.map((tab) => tab.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
    expect(tabs[0]).toHaveClass("tab");
    expect(screen.getByText("7")).toHaveClass("tab-count");
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  it("keeps the selected tab as the only tab stop", () => {
    render(<Harness />);
    expect(screen.getAllByRole("tab").map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);
  });

  it("points every tab's aria-controls at the one panel, which names the selected tab", () => {
    render(<Harness />);
    const panel = screen.getByRole("tabpanel");
    for (const tab of screen.getAllByRole("tab")) expect(tab.getAttribute("aria-controls")).toBe(panel.id);
    expect(document.getElementById(panel.id)).toBe(panel);
    expect(panel).toHaveAccessibleName("Alpha");
  });

  it("selects on click and moves the tab stop", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.click(screen.getByRole("tab", { name: /Beta/ }));
    expect(onChange).toHaveBeenCalledWith("b");
    expect(screen.getByRole("tab", { name: /Beta/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /Beta/ }).tabIndex).toBe(0);
    expect(screen.getByRole("tabpanel")).toHaveTextContent("panel b");
  });

  it("ArrowRight and ArrowLeft move focus and select, wrapping at both ends", async () => {
    render(<Harness />);
    screen.getByRole("tab", { name: "Alpha" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: /Beta/ })).toHaveFocus();
    expect(screen.getByRole("tab", { name: /Beta/ })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Alpha" })).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "Gamma" })).toHaveFocus();
    expect(screen.getByRole("tabpanel")).toHaveTextContent("panel c");
  });

  it("Home and End jump to the first and last tab", async () => {
    render(<Harness />);
    screen.getByRole("tab", { name: "Alpha" }).focus();
    await userEvent.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Gamma" })).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(screen.getByRole("tab", { name: "Alpha" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Alpha" })).toHaveAttribute("aria-selected", "true");
  });

  it("leaves Up and Down to the page", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    screen.getByRole("tab", { name: "Alpha" }).focus();
    await userEvent.keyboard("{ArrowDown}{ArrowUp}");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("tab ids are unique per idBase", () => {
    render(
      <>
        <Tabs idBase="one" label="First" tabs={TABS} value="a" onChange={() => undefined} />
        <Tabs idBase="two" label="Second" tabs={TABS} value="a" onChange={() => undefined} />
      </>,
    );
    const ids = screen.getAllByRole("tab").map((tab) => tab.id);
    expect(new Set(ids).size).toBe(6);
  });

  describe("manual activation", () => {
    it("arrow keys, Home and End only move focus; the selection and tab stop stay", async () => {
      const onChange = vi.fn();
      render(<Harness activation="manual" onChange={onChange} />);
      screen.getByRole("tab", { name: "Alpha" }).focus();
      await userEvent.keyboard("{ArrowRight}");
      expect(screen.getByRole("tab", { name: /Beta/ })).toHaveFocus();
      await userEvent.keyboard("{End}");
      expect(screen.getByRole("tab", { name: "Gamma" })).toHaveFocus();
      await userEvent.keyboard("{ArrowRight}");
      expect(screen.getByRole("tab", { name: "Alpha" })).toHaveFocus();
      await userEvent.keyboard("{ArrowLeft}{Home}");
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.getAllByRole("tab").map((tab) => tab.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
      expect(screen.getByRole("tabpanel")).toHaveTextContent("panel a");
    });

    it("keeps one tab stop while focus roams, then Enter selects the focused tab", async () => {
      const onChange = vi.fn();
      render(<Harness activation="manual" onChange={onChange} />);
      screen.getByRole("tab", { name: "Alpha" }).focus();
      await userEvent.keyboard("{ArrowRight}");
      expect(screen.getAllByRole("tab").map((tab) => tab.tabIndex)).toEqual([-1, 0, -1]);
      await userEvent.keyboard("{Enter}");
      expect(onChange).toHaveBeenCalledWith("b");
      expect(screen.getByRole("tab", { name: /Beta/ })).toHaveAttribute("aria-selected", "true");
      expect(screen.getAllByRole("tab").map((tab) => tab.tabIndex)).toEqual([-1, 0, -1]);
    });

    it("Space selects the focused tab", async () => {
      const onChange = vi.fn();
      render(<Harness activation="manual" onChange={onChange} />);
      screen.getByRole("tab", { name: "Alpha" }).focus();
      await userEvent.keyboard("{ArrowLeft} ");
      expect(onChange).toHaveBeenCalledWith("c");
    });

    it("the tab stop returns to the selected tab when the selection changes elsewhere", () => {
      const { rerender } = render(<Tabs idBase="t" label="Views" tabs={TABS} value="a" activation="manual" onChange={() => undefined} />);
      rerender(<Tabs idBase="t" label="Views" tabs={TABS} value="c" activation="manual" onChange={() => undefined} />);
      expect(screen.getAllByRole("tab").map((tab) => tab.tabIndex)).toEqual([-1, -1, 0]);
    });

    it("moves focus without selecting when the focused tab is not the selected one", async () => {
      render(<Harness activation="manual" />);
      await userEvent.click(screen.getByRole("tab", { name: /Beta/ }));
      await userEvent.keyboard("{ArrowRight}");
      expect(screen.getByRole("tab", { name: "Gamma" })).toHaveFocus();
      expect(screen.getByRole("tab", { name: /Beta/ })).toHaveAttribute("aria-selected", "true");
    });
  });
});
