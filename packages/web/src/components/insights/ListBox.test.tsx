// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FieldValue } from "../../lib/associative/data-model.js";
import { axeViolations } from "../../test-support/axe.js";
import { ListBox } from "./ListBox.js";

const values: FieldValue[] = [
  { value: "claude", label: "claude", state: "selected", count: 3 },
  { value: "gpt-5", label: "gpt-5", state: "alternative", count: 0 },
  { value: "o3", label: "o3", state: "excluded", count: 0 },
  { value: "gemini", label: "gemini", state: "possible", count: 2 },
];

function renderListBox(overrides: Partial<Parameters<typeof ListBox>[0]> = {}) {
  const onSelect = vi.fn();
  const onClear = vi.fn();
  render(<ListBox label="Model" values={values} onSelect={onSelect} onClear={onClear} {...overrides} />);
  return { onSelect, onClear, list: screen.getByRole("listbox", { name: "Model" }) };
}

describe("ListBox", () => {
  it("shows every value with its associative state", () => {
    const { list } = renderListBox();
    const options = within(list).getAllByRole("option");
    expect(options.map((option) => option.getAttribute("data-state"))).toEqual(["selected", "alternative", "excluded", "possible"]);
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    expect(options[1]).toHaveAttribute("aria-selected", "false");
    expect(options[0]).toHaveTextContent("claude");
    expect(options[0]).toHaveTextContent("3");
  });

  it("selects only the clicked value, or toggles it with Ctrl/⌘", () => {
    const { list, onSelect } = renderListBox();
    fireEvent.click(within(list).getByRole("option", { name: /gpt-5/ }));
    expect(onSelect).toHaveBeenLastCalledWith("gpt-5", false);
    fireEvent.click(within(list).getByRole("option", { name: /o3/ }), { ctrlKey: true });
    expect(onSelect).toHaveBeenLastCalledWith("o3", true);
    fireEvent.click(within(list).getByRole("option", { name: /o3/ }), { metaKey: true });
    expect(onSelect).toHaveBeenLastCalledWith("o3", true);
  });

  it("selects with the keyboard", () => {
    const { list, onSelect } = renderListBox();
    fireEvent.keyDown(within(list).getByRole("option", { name: /claude/ }), { key: "Enter" });
    expect(onSelect).toHaveBeenLastCalledWith("claude", false);
  });

  it("offers a clear button only while the field has a selection", () => {
    const { onClear } = renderListBox();
    fireEvent.click(screen.getByRole("button", { name: "Clear Model selection" }));
    expect(onClear).toHaveBeenCalled();
  });

  it("hides the clear button without a selection", () => {
    renderListBox({ values: values.map((value) => ({ ...value, state: "possible" as const })) });
    expect(screen.queryByRole("button", { name: "Clear Model selection" })).not.toBeInTheDocument();
  });

  it("filters long lists with a search box", () => {
    const many = Array.from({ length: 12 }, (_, index) => ({
      value: `v${index}`,
      label: `value ${index}`,
      state: "possible" as const,
      count: 1,
    }));
    const { list } = renderListBox({ values: many });
    fireEvent.change(screen.getByRole("searchbox", { name: "Search Model" }), { target: { value: "value 1" } });
    expect(within(list).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "value 11",
      "value 101",
      "value 111",
    ]);
  });

  it("says when the field has no values", () => {
    renderListBox({ values: [] });
    expect(screen.getByText("No values")).toBeInTheDocument();
  });

  // Ledger v2 step 10: a cue besides color for every state.
  describe("state cues", () => {
    const optionFor = (list: HTMLElement, label: string) => within(list).getByRole("option", { name: new RegExp(label) });
    const markOf = (option: HTMLElement) => option.querySelector(".listbox-mark");

    it("marks selected as a filled square, alternative as a hollow one, and leaves possible and excluded unmarked", () => {
      const { list } = renderListBox();
      expect(markOf(optionFor(list, "claude"))).toHaveClass("listbox-mark--filled");
      expect(markOf(optionFor(list, "gpt-5"))).toHaveClass("listbox-mark--hollow");
      for (const label of ["o3", "gemini"]) {
        const mark = markOf(optionFor(list, label));
        expect(mark).not.toBeNull();
        expect(mark).not.toHaveClass("listbox-mark--filled");
        expect(mark).not.toHaveClass("listbox-mark--hollow");
      }
    });

    it("reserves the mark's space in every row so labels line up", () => {
      const { list } = renderListBox();
      for (const option of within(list).getAllByRole("option")) {
        expect(option.firstElementChild).toHaveClass("listbox-mark");
      }
    });

    it("hides the marks from assistive technology", () => {
      const { list } = renderListBox();
      for (const mark of list.querySelectorAll(".listbox-mark")) expect(mark).toHaveAttribute("aria-hidden", "true");
    });

    it("gives every state its own accessible description, without relying on the title", () => {
      const { list } = renderListBox();
      const descriptions = within(list)
        .getAllByRole("option")
        .map((option) => {
          const id = option.getAttribute("aria-describedby");
          expect(id, option.textContent ?? "").toBeTruthy();
          return document.getElementById(id!)?.textContent;
        });
      expect(descriptions).toEqual([
        "Selected",
        "Not selected, but would be possible if this field's selection changed",
        "Excluded by the current selections",
        "Associated with the current selections",
      ]);
      expect(new Set(descriptions).size).toBe(4);
    });

    it("keeps the option's accessible name to the label and the count", () => {
      const { list } = renderListBox();
      expect(within(list).getAllByRole("option")[0]).toHaveAccessibleName("claude3");
    });

    it("has no axe violations with all four states shown", async () => {
      const { list } = renderListBox();
      expect(await axeViolations(list)).toEqual([]);
    });
  });
});
