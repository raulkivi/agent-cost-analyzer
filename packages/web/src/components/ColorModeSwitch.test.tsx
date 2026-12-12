// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ColorModeSwitch } from "./ColorModeSwitch.js";

describe("ColorModeSwitch", () => {
  it("is a select named Color theme offering Auto, Light, Dark, Paper and High contrast, in that order", () => {
    render(<ColorModeSwitch preference="auto" onChange={vi.fn()} />);
    const select = screen.getByRole("combobox", { name: "Color theme" });
    expect(within(select).getAllByRole("option").map((option) => option.textContent)).toEqual(["Auto", "Light", "Dark", "Paper", "High contrast"]);
  });

  it.each([
    ["auto", "Auto"],
    ["light", "Light"],
    ["dark", "Dark"],
    ["paper", "Paper"],
    ["contrast", "High contrast"],
  ] as const)("shows the %s preference as selected", (preference, label) => {
    render(<ColorModeSwitch preference={preference} onChange={vi.fn()} />);
    expect(screen.getByRole("option", { name: label })).toHaveProperty("selected", true);
  });

  it("reports Paper and High contrast as paper and contrast", () => {
    const onChange = vi.fn();
    render(<ColorModeSwitch preference="auto" onChange={onChange} />);
    const select = screen.getByRole("combobox", { name: "Color theme" });
    fireEvent.change(select, { target: { value: "paper" } });
    expect(onChange).toHaveBeenLastCalledWith("paper");
    fireEvent.change(select, { target: { value: "contrast" } });
    expect(onChange).toHaveBeenLastCalledWith("contrast");
    fireEvent.change(select, { target: { value: "dark" } });
    expect(onChange).toHaveBeenLastCalledWith("dark");
  });

  it("shows a visible Color theme label that names the select", () => {
    render(<ColorModeSwitch preference="auto" onChange={vi.fn()} />);
    expect(screen.getByText("Color theme", { selector: ".display-menu-label" })).toBeVisible();
    expect(screen.getByRole("combobox", { name: "Color theme" })).toBeInTheDocument();
  });
});
