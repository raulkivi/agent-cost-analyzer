// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axeViolations } from "../test-support/axe.js";
import { replayTickCount, ReplayCompareBars, type ReplayCompareBar } from "./ReplayCompareBars.js";

const usd = (value: number) => `$${value.toFixed(2)}`;

const BARS: ReplayCompareBar[] = [
  { key: "opus", label: "claude-opus-5.5", sublabel: "Measured model", value: 4.79, isMeasuredModel: true },
  { key: "gpt", label: "gpt-6.1-sol", sublabel: "OpenAI API", value: 3.36, isMeasuredModel: false },
  { key: "grok", label: "grok-4.7", sublabel: "xAI API", value: null, isMeasuredModel: false, unknownReason: "replayed, but not priced" },
];

function renderBars(bars = BARS, measured: number | null = 4.82) {
  return render(<ReplayCompareBars ariaLabel="Simulated total per model" unit="USD" bars={bars} measured={measured} format={usd} />);
}

// The axis follows the shared tick spec (charts-core.md §6, §8 decision 4),
// not the chart's own: W26's §7 row says a top of 11.69 reaches 12 in steps of
// 2, where the old scale reached 15 in steps of 5.
describe("ReplayCompareBars: the axis", () => {
  const ticksOf = (container: HTMLElement) => [...container.querySelectorAll("[data-tick]")].map((tick) => tick.textContent);

  it("reaches 12 in steps of 2 for a top of 11.69", () => {
    const { container } = renderBars([{ key: "big", label: "big-model", sublabel: "API", value: 11.69, isMeasuredModel: false }], 4.82);
    expect(ticksOf(container)).toEqual(["$0.00", "$2.00", "$4.00", "$6.00", "$8.00", "$10.00", "$12.00"]);
    // 11.69 on a scale of 0 to 12.
    expect(container.querySelector<HTMLElement>('[data-bar="big"]')!.style.width).toBe("97.42%");
  });

  it("reaches 5 in steps of 1 for a top of 4.82, and spans the measured line when it is the top", () => {
    expect(ticksOf(renderBars().container)).toEqual(["$0.00", "$1.00", "$2.00", "$3.00", "$4.00", "$5.00"]);
    cleanup();
    expect(ticksOf(renderBars([BARS[1]!], 9.65).container)).toEqual(["$0.00", "$2.00", "$4.00", "$6.00", "$8.00", "$10.00"]);
  });

  it("falls back to an axis of 0 to 1 when nothing is known", () => {
    const { container } = renderBars([{ ...BARS[2]! }], null);
    expect(ticksOf(container)[0]).toBe("$0.00");
    expect(ticksOf(container).at(-1)).toBe("$1.00");
  });
});

// The core's tick spec aims at about five ticks; a narrow chart keeps fewer so
// that the labels do not run into each other (a top of 11.69 would write seven).
describe("replayTickCount", () => {
  it("asks for five ticks until the width is known, and fewer in a narrow plot, never below two", () => {
    expect(replayTickCount(undefined)).toBe(5);
    expect(replayTickCount(900)).toBe(5);
    expect(replayTickCount(400)).toBe(3);
    expect(replayTickCount(300)).toBe(2);
    expect(replayTickCount(0)).toBe(2);
    expect(replayTickCount(-50)).toBe(2);
  });
});

describe("ReplayCompareBars", () => {
  it("is one image whose name reads every total, the measured one and the own model", () => {
    renderBars();
    expect(screen.getByRole("img", { name: "Simulated total per model, measured $4.82: claude-opus-5.5 (measured model) $4.79, gpt-6.1-sol $3.36, grok-4.7 unknown." })).toBeInTheDocument();
  });

  it("draws one bar per known total, sized on a zero-based scale, with its value beside it", () => {
    const { container } = renderBars();
    const bars = [...container.querySelectorAll<HTMLElement>("[data-bar]")];
    expect(bars.map((bar) => bar.dataset.bar)).toEqual(["opus", "gpt"]);
    // Scale 0..5: 4.79 → 95.8%, 3.36 → 67.2%.
    expect(bars.map((bar) => bar.style.width)).toEqual(["95.8%", "67.2%"]);
    expect(screen.getByText("$4.79")).toBeInTheDocument();
    expect(screen.getByText("$3.36")).toBeInTheDocument();
  });

  it("tells the own model apart by hatching and an outline, not by colour alone", () => {
    const { container } = renderBars();
    const own = container.querySelector<HTMLElement>('[data-bar="opus"]')!;
    const other = container.querySelector<HTMLElement>('[data-bar="gpt"]')!;
    expect(own.dataset.measuredModel).toBe("true");
    expect(own.style.backgroundImage).toContain("repeating-linear-gradient");
    expect(own.style.border).toContain("solid");
    expect(other.style.backgroundImage).toBe("");
    // Every bar has an outline, so High Contrast (no fills to rely on) still shows it.
    expect(other.style.border).toContain("solid");
    expect(screen.getByText("Measured model")).toBeInTheDocument();
  });

  it("writes an unknown total as unknown with its reason, with no bar at all", () => {
    const { container } = renderBars();
    expect(container.querySelector('[data-bar="grok"]')).toBeNull();
    const row = container.querySelector<HTMLElement>('[data-row="grok"]')!;
    expect(row).toHaveTextContent("unknown");
    expect(row).toHaveTextContent("replayed, but not priced");
    expect(row).not.toHaveTextContent("$0");
  });

  // W26's §7 row: an unknown model also gets a gap marker beside the word.
  it("marks an unknown total with a gap marker beside the word, which is not a bar", () => {
    const { container } = renderBars();
    const gap = container.querySelector<HTMLElement>('[data-row="grok"] [data-unknown]')!;
    expect(gap).toHaveTextContent("unknown");
    expect(gap.querySelector("[data-gap]")).not.toBeNull();
    expect(container.querySelectorAll("[data-unknown]")).toHaveLength(1);
  });

  it("draws the measured total as a dashed reference line, labelled", () => {
    const { container } = renderBars();
    const line = container.querySelector<HTMLElement>("[data-reference]")!;
    expect(line.style.left).toBe("96.4%");
    expect(line.style.borderLeft).toContain("dashed");
    // Labelled on the plot and in the legend.
    expect(screen.getAllByText("Measured $4.82")).toHaveLength(2);
  });

  it("leaves the reference line out when the measured total is unknown", () => {
    const { container } = renderBars(BARS, null);
    expect(container.querySelector("[data-reference]")).toBeNull();
    expect(screen.getByRole("img", { name: /measured unknown:/ })).toBeInTheDocument();
  });

  it("has a legend for the own model's pattern and the reference line", () => {
    renderBars();
    const legend = screen.getByRole("list", { name: "Legend" });
    expect(within(legend).getByText("Other model")).toBeInTheDocument();
    expect(within(legend).getByText("Session's own model (hatched, outlined)")).toBeInTheDocument();
    expect(within(legend).getByText("Measured $4.82")).toBeInTheDocument();
  });

  it("swaps to a table of the same figures, unknown kept as unknown", () => {
    renderBars();
    fireEvent.click(screen.getByRole("button", { name: "View as table" }));
    const table = screen.getByRole("table", { name: "Simulated total per model" });
    expect(within(table).getByRole("rowheader", { name: "claude-opus-5.5 (measured model)" })).toBeInTheDocument();
    const grok = within(table).getByRole("rowheader", { name: "grok-4.7" }).closest("tr")!;
    expect(grok).toHaveTextContent("unknown");
    // The reason is the table's Note column.
    expect(grok).toHaveTextContent("replayed, but not priced");
    const measured = within(table).getByRole("rowheader", { name: "Measured" }).closest("tr")!;
    expect(measured).toHaveTextContent("$4.82");
  });

  it("has no axe violations", async () => {
    renderBars();
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
