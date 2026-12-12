// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { CenterView } from "../routes/shell-view.js";
import { CenterViewSelect } from "./CenterViewSelect.js";

const options = [
  { value: "turns", label: "Turns" },
  { value: "rollup", label: "All sessions" },
] as const;

describe("CenterViewSelect", () => {
  it("is a select labeled View at narrow widths", async () => {
    const onChange = vi.fn<(view: CenterView) => void>();
    const { container } = render(<CenterViewSelect idBase="c" layout="narrow" options={options} value="turns" onChange={onChange} />);
    const select = screen.getByRole("combobox", { name: "View" });
    expect(container.querySelector("label.view-select > span.text-muted")?.textContent).toBe("View");
    expect(select.className).toBe("input");
    expect([...select.querySelectorAll("option")].map((option) => option.textContent)).toEqual(["Turns", "All sessions"]);
    await userEvent.setup().selectOptions(select, "rollup");
    expect(onChange).toHaveBeenCalledWith("rollup");
  });

  it("is a manual-activation tablist named Center views at other widths", async () => {
    const onChange = vi.fn<(view: CenterView) => void>();
    render(<CenterViewSelect idBase="c" layout="medium" options={options} value="turns" onChange={onChange} />);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(screen.getByRole("tablist", { name: "Center views" })).toHaveClass("tabs");
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Turns", "All sessions"]);
    expect(screen.getByRole("tab", { name: "Turns" })).toHaveAttribute("aria-selected", "true");
    const user = userEvent.setup();
    await user.keyboard("{Tab}{ArrowRight}");
    expect(screen.getByRole("tab", { name: "All sessions" })).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith("rollup");
  });

  it("clicking a tab selects its view", async () => {
    const onChange = vi.fn<(view: CenterView) => void>();
    render(<CenterViewSelect idBase="c" layout="wide" options={options} value="turns" onChange={onChange} />);
    await userEvent.setup().click(screen.getByRole("tab", { name: "All sessions" }));
    expect(onChange).toHaveBeenCalledWith("rollup");
  });
});
