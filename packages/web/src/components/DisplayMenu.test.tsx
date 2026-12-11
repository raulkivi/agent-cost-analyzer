// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DisplayMenu } from "./DisplayMenu.js";

const density = { preference: "dense" as const, onChange: vi.fn() };

describe("DisplayMenu", () => {
  it("is a closed Display button until clicked", () => {
    render(<DisplayMenu density={density} />);
    const button = screen.getByRole("button", { name: "Display" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("radiogroup", { name: "Density" })).not.toBeInTheDocument();
  });

  it("opens on click with the Density group, aria-expanded and aria-controls set", () => {
    render(<DisplayMenu density={density} />);
    const button = screen.getByRole("button", { name: "Display" });
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const group = screen.getByRole("radiogroup", { name: "Density" });
    expect(button.getAttribute("aria-controls")).toBeTruthy();
    expect(document.getElementById(button.getAttribute("aria-controls")!)).toContainElement(group);
    expect(screen.getByRole("radio", { name: "Dense" })).toBeChecked();
  });

  it("opens with Enter and Space from the keyboard", async () => {
    const user = userEvent.setup();
    render(<DisplayMenu density={density} />);
    await user.tab();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("radiogroup", { name: "Density" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.keyboard(" ");
    expect(screen.getByRole("radiogroup", { name: "Density" })).toBeInTheDocument();
  });

  it("closes on Escape and returns focus to the button", async () => {
    const user = userEvent.setup();
    render(<DisplayMenu density={density} />);
    const button = screen.getByRole("button", { name: "Display" });
    await user.click(button);
    await user.click(screen.getByRole("radio", { name: "Comfortable" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("radiogroup", { name: "Density" })).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("closes on a pointer press outside, and not on one inside", () => {
    render(
      <>
        <button type="button">Elsewhere</button>
        <DisplayMenu density={density} />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    fireEvent.pointerDown(screen.getByRole("radiogroup", { name: "Density" }));
    expect(screen.getByRole("radiogroup", { name: "Density" })).toBeInTheDocument();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Elsewhere" }));
    expect(screen.queryByRole("radiogroup", { name: "Density" })).not.toBeInTheDocument();
  });

  it("reports the chosen density", () => {
    const onChange = vi.fn();
    render(<DisplayMenu density={{ preference: "dense", onChange }} />);
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    fireEvent.click(screen.getByRole("radio", { name: "Comfortable" }));
    expect(onChange).toHaveBeenCalledWith("comfortable");
  });
});
