// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ScrubberSeries } from "../lib/scrubber-model.js";
import { axeViolations } from "../test-support/axe.js";
import { TimelineScrubber } from "./TimelineScrubber.js";

// Ledger v2 step 10 (TimelineScrubber spec, owner decisions 2026-12-12): a
// strip of one column per turn, its height the turn's cost, as one slider.

const series = (costs: (number | null)[], compactions: number[] = [], basis: ScrubberSeries["basis"] = "billed"): ScrubberSeries => ({
  basis,
  currency: basis === null ? null : basis === "billed" ? "AI_CREDITS" : "USD",
  turns: costs.map((cost, index) => ({ cost, compaction: compactions.includes(index) })),
});

const EIGHT = series([4.2, 2.19, 5.37, 2.34, 5.48, null, 5.79, 2.57], [3]);

function Harness({ initial = 2, data = EIGHT, onSelect }: { initial?: number; data?: ScrubberSeries; onSelect?(turn: number): void }) {
  const [turn, setTurn] = useState(initial);
  return (
    <TimelineScrubber
      series={data}
      selectedTurnIndex={turn}
      onSelectTurn={(next) => {
        setTurn(next);
        onSelect?.(next);
      }}
    />
  );
}

const columns = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>(".scrubber-turn")];

describe("TimelineScrubber", () => {
  it("is exactly one slider named Timeline, spanning every turn 1-indexed", () => {
    render(<Harness />);
    expect(screen.getAllByRole("slider")).toHaveLength(1);
    const slider = screen.getByRole("slider", { name: "Timeline" });
    expect(slider).toHaveAttribute("aria-valuemin", "1");
    expect(slider).toHaveAttribute("aria-valuemax", "8");
    expect(slider).toHaveAttribute("aria-valuenow", "3");
    expect(slider).toHaveAttribute("aria-valuetext", "Turn 3 of 8: 5.37 AI Credits");
    expect(slider).toHaveAttribute("tabindex", "0");
  });

  it("heads the strip with the position and the turn's cost in its unit", () => {
    render(<Harness />);
    expect(screen.getByText("Timeline")).toBeInTheDocument();
    expect(screen.getByText("Turn 3 of 8 · 5.37 AI Credits")).toBeInTheDocument();
  });

  it("draws one column per turn, with the current one marked and no column a tab stop", () => {
    const { container } = render(<Harness />);
    const all = columns(container);
    expect(all).toHaveLength(8);
    expect(all.map((column) => column.getAttribute("aria-current"))).toEqual([null, null, "true", null, null, null, null, null]);
    for (const column of all) {
      expect(column.hasAttribute("tabindex")).toBe(false);
      expect(column.tagName).toBe("SPAN");
    }
  });

  it("draws heights on the 32px strip, the most expensive turn full", () => {
    const { container } = render(<Harness />);
    const heights = columns(container).map((column) => column.style.height);
    expect(heights[6]).toBe("32px");
    expect(heights[1]).toBe(`${Math.round((2.19 / 5.79) * 32)}px`);
  });

  it("draws an unknown turn hatched at half height, titled 'Turn N: cost unknown'", () => {
    const { container } = render(<Harness />);
    const unknown = columns(container)[5]!;
    expect(unknown).toHaveClass("scrubber-turn", "is-unknown");
    expect(unknown.style.height).toBe("16px");
    expect(unknown).toHaveAttribute("title", "Turn 6: cost unknown");
  });

  it("gives a compaction turn its cap and says so in the title", () => {
    const { container } = render(<Harness />);
    const compaction = columns(container)[3]!;
    expect(compaction).toHaveClass("is-compaction");
    expect(compaction).toHaveAttribute("title", "Turn 4: 2.34 AI Credits, context compacted");
  });

  it("moves one turn with the arrow keys and jumps with Home and End", async () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    const slider = screen.getByRole("slider");
    slider.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(slider).toHaveAttribute("aria-valuenow", "4");
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(slider).toHaveAttribute("aria-valuenow", "2");
    await userEvent.keyboard("{End}");
    expect(slider).toHaveAttribute("aria-valuenow", "8");
    expect(slider).toHaveAttribute("aria-valuetext", "Turn 8 of 8: 2.57 AI Credits");
    await userEvent.keyboard("{Home}");
    expect(slider).toHaveAttribute("aria-valuenow", "1");
    expect(onSelect.mock.calls.map(([turn]) => turn)).toEqual([3, 2, 1, 7, 0]);
  });

  it("does not call back when a key would not move", async () => {
    const onSelect = vi.fn();
    render(<Harness initial={0} onSelect={onSelect} />);
    screen.getByRole("slider").focus();
    await userEvent.keyboard("{ArrowLeft}{Home}");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("says cost unknown in the head and the value of an unknown turn", () => {
    render(<Harness initial={5} />);
    expect(screen.getByText("Turn 6 of 8 · cost unknown")).toBeInTheDocument();
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuetext", "Turn 6 of 8: cost unknown");
  });

  it("gives pointer users Previous and Next, disabled at the ends", async () => {
    const onSelect = vi.fn();
    const { unmount } = render(<Harness initial={0} onSelect={onSelect} />);
    const previous = screen.getByRole("button", { name: "Previous" });
    const next = screen.getByRole("button", { name: "Next" });
    expect(previous).toBeDisabled();
    await userEvent.click(next);
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuenow", "2");
    expect(previous).toBeEnabled();
    await userEvent.click(previous);
    expect(onSelect.mock.calls.map(([turn]) => turn)).toEqual([1, 0]);
    unmount();
    render(<Harness initial={7} />);
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("selects the turn of a clicked column", async () => {
    const onSelect = vi.fn();
    const { container } = render(<Harness onSelect={onSelect} />);
    await userEvent.click(columns(container)[6]!);
    expect(onSelect).toHaveBeenCalledWith(6);
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuenow", "7");
  });

  it("selects by position on the strip where no column is under the pointer", () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    const slider = screen.getByRole("slider");
    slider.getBoundingClientRect = () => ({ left: 100, width: 800, top: 0, height: 32, right: 900, bottom: 32, x: 100, y: 0, toJSON: () => ({}) });
    // 750px in: the eighth of eight columns.
    fireEvent.pointerDown(slider, { clientX: 850, button: 0, buttons: 1 });
    expect(onSelect).toHaveBeenCalledWith(7);
  });

  // The range input it replaces could be dragged; the strip can too.
  it("follows the pointer while it is dragged along the strip, and stops when released", () => {
    const onSelect = vi.fn();
    render(<Harness initial={0} onSelect={onSelect} />);
    const slider = screen.getByRole("slider");
    slider.getBoundingClientRect = () => ({ left: 0, width: 800, top: 0, height: 32, right: 800, bottom: 32, x: 0, y: 0, toJSON: () => ({}) });
    fireEvent.pointerDown(slider, { clientX: 10, button: 0, buttons: 1 });
    fireEvent.pointerMove(slider, { clientX: 310, buttons: 1 });
    fireEvent.pointerMove(slider, { clientX: 510, buttons: 1 });
    fireEvent.pointerUp(slider, { clientX: 510 });
    fireEvent.pointerMove(slider, { clientX: 790, buttons: 0 });
    expect(onSelect.mock.calls.map(([turn]) => turn)).toEqual([3, 5]);
  });

  it("keeps a long session to one column a pixel, and a click picks a shared column's first turn", async () => {
    const onSelect = vi.fn();
    const long = series(new Array(5000).fill(1));
    const { container } = render(<TimelineScrubber series={long} selectedTurnIndex={0} onSelectTurn={onSelect} stripWidth={900} />);
    const all = columns(container);
    expect(all.length).toBeLessThanOrEqual(900);
    expect(container.querySelector(".scrubber-track")).toHaveClass("scrubber-track--tight");
    await userEvent.click(all[1]!);
    expect(onSelect).toHaveBeenCalledWith(Math.ceil(5000 / 900));
  });

  it("keeps the 2px gaps while the columns are wide enough", () => {
    const { container } = render(<Harness />);
    expect(container.querySelector(".scrubber-track")).not.toHaveClass("scrubber-track--tight");
  });

  it("draws a session with no cost at all as unknown columns, never zero", () => {
    const { container } = render(<Harness data={series([null, null, null], [], null)} initial={1} />);
    expect(columns(container).every((column) => column.classList.contains("is-unknown") && column.style.height === "16px")).toBe(true);
    expect(screen.getByText("Turn 2 of 3 · cost unknown")).toBeInTheDocument();
  });

  it("shows a session with no turns without a slider", () => {
    render(<TimelineScrubber series={series([])} selectedTurnIndex={0} onSelectTurn={vi.fn()} />);
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    expect(screen.getByText("No turns")).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    const { container } = render(<Harness />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
