// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Drawer } from "./Drawer.js";

function Host({ placement = "side" as const, foot }: { placement?: "side" | "inline"; foot?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Details
      </button>
      <button type="button">Elsewhere</button>
      {open && (
        <Drawer title="Turn 7 details" placement={placement} foot={foot} onClose={() => setOpen(false)}>
          <button type="button">Inside</button>
        </Drawer>
      )}
    </>
  );
}

// Ledger v2 Drawer spec, with one deliberate deviation (owner decision
// 2026-12-12): the side drawer is NOT modal, because the turn view is used by
// stepping through turns with the details open. Same region, no scrim, no trap.
describe("Drawer, side placement", () => {
  it("is a region named by its heading, with a Close button, not modal", () => {
    render(
      <Drawer title="Turn 7 details" onClose={vi.fn()}>
        content
      </Drawer>,
    );

    const region = screen.getByRole("region", { name: "Turn 7 details" });
    expect(region).not.toHaveAttribute("aria-modal");
    expect(region).toHaveTextContent("content");
    expect(screen.getByRole("heading", { name: "Turn 7 details" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close details" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("is the drawer alone, with a head, a body and no foot unless given one, and no backdrop", () => {
    const { container } = render(
      <Drawer title="t" onClose={vi.fn()}>
        x
      </Drawer>,
    );
    const drawer = screen.getByRole("region");
    expect(drawer).toHaveClass("drawer", "drawer--side");
    expect(container.firstElementChild).toBe(drawer);
    expect(container.querySelector(".drawer-backdrop")).toBeNull();
    expect(drawer.children).toHaveLength(2);
    expect(drawer.children[0]).toHaveClass("drawer-head");
    expect(drawer.children[0]!.querySelector(".drawer-title")).toHaveTextContent("t");
    expect(drawer.children[1]).toHaveClass("drawer-body");
    expect(drawer.children[1]).toHaveTextContent("x");
  });

  it("puts a given foot last, outside the scrolling body", () => {
    render(
      <Drawer title="t" foot={<button type="button">Done</button>} onClose={vi.fn()}>
        x
      </Drawer>,
    );
    const drawer = screen.getByRole("region");
    expect(drawer.children).toHaveLength(3);
    expect(drawer.lastElementChild).toHaveClass("drawer-foot");
    expect(drawer.querySelector(".drawer-body")).not.toContainElement(screen.getByRole("button", { name: "Done" }));
  });

  it("takes focus when it opens and gives it back on close", async () => {
    const user = userEvent.setup();
    render(<Host />);

    await user.click(screen.getByRole("button", { name: "Details" }));
    expect(screen.getByRole("button", { name: "Close details" })).toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Close details" }));
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Details" })).toHaveFocus();
  });

  it("closes on Escape and gives focus back", async () => {
    const user = userEvent.setup();
    render(<Host />);
    await user.click(screen.getByRole("button", { name: "Details" }));

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Details" })).toHaveFocus();
  });

  it("doesn't trap focus: Tab leaves it", async () => {
    const user = userEvent.setup();
    render(<Host />);
    await user.click(screen.getByRole("button", { name: "Details" }));

    await user.tab();
    expect(screen.getByRole("button", { name: "Inside" })).toHaveFocus();
    await user.tab();
    expect(document.body).toHaveFocus();
  });

  it("stays open for a click on the page behind it", async () => {
    const user = userEvent.setup();
    render(<Host />);
    await user.click(screen.getByRole("button", { name: "Details" }));

    await user.click(screen.getByRole("button", { name: "Elsewhere" }));

    expect(screen.getByRole("region", { name: "Turn 7 details" })).toBeInTheDocument();
  });
});

describe("Drawer, inline placement", () => {
  it("is a region named by its heading, not modal, with the head and the content as they were", () => {
    render(
      <Drawer title="Turn 7 details" placement="inline" onClose={vi.fn()}>
        content
      </Drawer>,
    );

    const region = screen.getByRole("region", { name: "Turn 7 details" });
    expect(region).toHaveClass("drawer", "drawer--inline");
    expect(region).not.toHaveAttribute("aria-modal");
    expect(region.parentElement).not.toHaveClass("drawer-backdrop");
    expect(region.firstElementChild).toHaveClass("drawer-head");
    expect(region.querySelector(".drawer-body, .drawer-foot")).toBeNull();
    expect(region).toHaveTextContent("content");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("takes focus when it opens, gives it back on close and closes on Escape", async () => {
    const user = userEvent.setup();
    render(<Host placement="inline" />);

    await user.click(screen.getByRole("button", { name: "Details" }));
    expect(screen.getByRole("button", { name: "Close details" })).toHaveFocus();
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Details" })).toHaveFocus();
  });

  it("doesn't trap focus: Tab leaves it", async () => {
    const user = userEvent.setup();
    render(<Host placement="inline" />);
    await user.click(screen.getByRole("button", { name: "Details" }));

    await user.tab();
    expect(screen.getByRole("button", { name: "Inside" })).toHaveFocus();
    await user.tab();
    expect(document.body).toHaveFocus();
  });
});
