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
    const { container } = render(<CenterViewSelect layout="narrow" options={options} value="turns" onChange={onChange} />);
    const select = screen.getByRole("combobox", { name: "View" });
    expect(container.querySelector("label.view-select > span.text-muted")?.textContent).toBe("View");
    expect(select.className).toBe("input");
    expect([...select.querySelectorAll("option")].map((option) => option.textContent)).toEqual(["Turns", "All sessions"]);
    await userEvent.setup().selectOptions(select, "rollup");
    expect(onChange).toHaveBeenCalledWith("rollup");
  });

  it("is the center-view segmented control at other widths", async () => {
    const onChange = vi.fn<(view: CenterView) => void>();
    const { container } = render(<CenterViewSelect layout="medium" options={options} value="turns" onChange={onChange} />);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(container.querySelector(".center-view-seg")).not.toBeNull();
    const radios = screen.getAllByRole("radio");
    expect(radios.map((radio) => radio.getAttribute("name"))).toEqual(["center-view", "center-view"]);
    await userEvent.setup().click(screen.getByLabelText("All sessions"));
    expect(onChange).toHaveBeenCalledWith("rollup");
  });
});
