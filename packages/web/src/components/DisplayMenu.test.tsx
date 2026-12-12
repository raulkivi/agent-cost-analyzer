// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DisplayMenu } from "./DisplayMenu.js";

const colorMode = { preference: "auto" as const, onChange: vi.fn() };
const density = { preference: "dense" as const, onChange: vi.fn() };

describe("DisplayMenu", () => {
  it("is a closed Display button until clicked", () => {
    render(<DisplayMenu colorMode={colorMode} density={density} />);
    const button = screen.getByRole("button", { name: "Display" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("radiogroup", { name: "Density" })).not.toBeInTheDocument();
  });

  it("opens on click with the Density group, aria-expanded and aria-controls set", () => {
    render(<DisplayMenu colorMode={colorMode} density={density} />);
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
    render(<DisplayMenu colorMode={colorMode} density={density} />);
    await user.tab();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("radiogroup", { name: "Density" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.keyboard(" ");
    expect(screen.getByRole("radiogroup", { name: "Density" })).toBeInTheDocument();
  });

  it("closes on Escape and returns focus to the button", async () => {
    const user = userEvent.setup();
    render(<DisplayMenu colorMode={colorMode} density={density} />);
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
        <DisplayMenu colorMode={colorMode} density={density} />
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
    render(<DisplayMenu colorMode={colorMode} density={{ preference: "dense", onChange }} />);
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    fireEvent.click(screen.getByRole("radio", { name: "Comfortable" }));
    expect(onChange).toHaveBeenCalledWith("comfortable");
  });

  it("holds the Color theme select first and the Density group second, each with a visible label", () => {
    render(<DisplayMenu colorMode={colorMode} density={density} />);
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    const select = screen.getByRole("combobox", { name: "Color theme" });
    const group = screen.getByRole("radiogroup", { name: "Density" });
    expect(select.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const panel = select.closest(".display-menu-panel") as HTMLElement;
    expect(within(panel).getByText("Color theme", { selector: ".display-menu-label" })).toBeVisible();
    expect(within(panel).getByText("Density", { selector: ".display-menu-label" })).toBeVisible();
  });

  it("reports the chosen theme and stays open, as it does for Density", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<DisplayMenu colorMode={{ preference: "auto", onChange }} density={density} />);
    await user.click(screen.getByRole("button", { name: "Display" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Color theme" }), "dark");
    expect(onChange).toHaveBeenCalledWith("dark");
    expect(screen.getByRole("combobox", { name: "Color theme" })).toBeInTheDocument();
  });

  it("closes on Escape from the theme select and returns focus to the button", async () => {
    const user = userEvent.setup();
    render(<DisplayMenu colorMode={colorMode} density={density} />);
    const button = screen.getByRole("button", { name: "Display" });
    await user.click(button);
    screen.getByRole("combobox", { name: "Color theme" }).focus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("combobox", { name: "Color theme" })).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("shows only the setting the host offers", () => {
    const { rerender } = render(<DisplayMenu colorMode={colorMode} />);
    fireEvent.click(screen.getByRole("button", { name: "Display" }));
    expect(screen.getByRole("combobox", { name: "Color theme" })).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "Density" })).not.toBeInTheDocument();
    rerender(<DisplayMenu density={density} />);
    expect(screen.queryByRole("combobox", { name: "Color theme" })).not.toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Density" })).toBeInTheDocument();
  });

  describe("the server line", () => {
    it.each([
      ["Server: ok · v1.0.0"],
      ["Server: checking…"],
      ["Server: degraded · v1.0.0"],
      ["Server: unreachable"],
    ])("shows %s last, below Density, once the panel is open", (line) => {
      render(<DisplayMenu colorMode={colorMode} density={density} serverLine={line} />);
      expect(screen.queryByText(line)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Display" }));
      const text = screen.getByText(line);
      expect(text).toHaveClass("display-menu-server");
      const group = screen.getByRole("radiogroup", { name: "Density" });
      expect(group.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(text.parentElement!.lastElementChild).toBe(text);
    });

    it("draws no line when none is given, and the button keeps its name", () => {
      render(<DisplayMenu colorMode={colorMode} density={density} />);
      fireEvent.click(screen.getByRole("button", { name: "Display" }));
      expect(document.querySelector(".display-menu-server")).toBeNull();
    });
  });
});
