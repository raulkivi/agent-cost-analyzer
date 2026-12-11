// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DensitySwitch } from "./DensitySwitch.js";

describe("DensitySwitch", () => {
  it("is a named radiogroup with Dense and Comfortable, the preference selected", () => {
    render(<DensitySwitch preference="comfortable" onChange={vi.fn()} />);
    expect(screen.getByRole("radiogroup", { name: "Density" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Comfortable" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Dense" })).not.toBeChecked();
  });

  it("reports the chosen preference", () => {
    const onChange = vi.fn();
    render(<DensitySwitch preference="dense" onChange={onChange} />);
    fireEvent.click(screen.getByRole("radio", { name: "Comfortable" }));
    expect(onChange).toHaveBeenCalledWith("comfortable");
  });

  it("is operable from the keyboard", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<DensitySwitch preference="dense" onChange={onChange} />);
    await user.tab();
    expect(screen.getByRole("radio", { name: "Dense" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenCalledWith("comfortable");
  });
});
