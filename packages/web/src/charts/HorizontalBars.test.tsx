// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { bars, known, partial, unknown } from "@agent-cost-analyzer/charts-core";
import { valueBarsModel, type ValueRow } from "../lib/bars-model.js";
import type { LegendItem } from "./chart-parts.js";
import { HorizontalBars } from "./HorizontalBars.js";

// What a caller builds from its counts: the model of the figures, and how
// each series looks. The tests keep their rows as values per series.
function Bars({ ariaLabel, series, rows, format = String, ...rest }: { ariaLabel: string; series: LegendItem[]; rows: ValueRow[]; format?: (value: number) => string; emptyText?: string; selectedKey?: string; onSelect?: (key: string) => void }) {
  return <HorizontalBars model={valueBarsModel({ title: ariaLabel, series, rows })} series={series} format={format} {...rest} />;
}

const series = [
  { id: "ok", label: "Succeeded", color: "var(--color-status-success)" },
  { id: "failed", label: "Failed", color: "var(--color-status-error)" },
];

describe("HorizontalBars", () => {
  it("renders one row per entry with its total at the bar tip", () => {
    render(
      <Bars
        ariaLabel="Programs"
        series={series}
        rows={[
          { key: "npm", label: "npm", values: { ok: 9, failed: 3 } },
          { key: "git", label: "git", values: { ok: 6, failed: 0 } },
        ]}
      />,
    );

    expect(screen.getByRole("button", { name: "npm 12: 9 Succeeded, 3 Failed" })).toHaveTextContent("12");
    expect(screen.getByRole("button", { name: "git 6: 6 Succeeded, 0 Failed" })).toHaveTextContent("6");
  });

  it("sizes segments relative to the largest row", () => {
    const { container } = render(
      <Bars
        ariaLabel="x"
        series={series}
        rows={[
          { key: "a", label: "a", values: { ok: 2, failed: 2 } },
          { key: "b", label: "b", values: { ok: 1, failed: 0 } },
        ]}
      />,
    );
    const widths = [...container.querySelectorAll("[data-segment]")].map((el) => (el as HTMLElement).style.width);
    expect(widths).toEqual(["50%", "50%", "25%"]);
  });

  it("shows a legend only for more than one series", () => {
    const rows = [{ key: "npm", label: "npm", values: { ok: 1, failed: 1 } }];
    const { rerender } = render(<Bars ariaLabel="x" series={series} rows={rows} />);
    expect(screen.getByRole("list", { name: "Legend" })).toBeInTheDocument();

    rerender(<Bars ariaLabel="x" series={[series[1]]} rows={rows} />);
    expect(screen.queryByRole("list", { name: "Legend" })).not.toBeInTheDocument();
  });

  it("calls onSelect and marks the selected row", () => {
    const onSelect = vi.fn();
    render(
      <Bars
        ariaLabel="x"
        series={[series[1]]}
        rows={[{ key: "timeout", label: "Timeout", values: { failed: 2 } }]}
        onSelect={onSelect}
        selectedKey="timeout"
      />,
    );

    const row = screen.getByRole("button", { name: "Timeout 2: 2 Failed" });
    fireEvent.click(row);
    expect(onSelect).toHaveBeenCalledWith("timeout");
    expect(row).toHaveAttribute("aria-pressed", "true");
  });

  // charts-core.md §7, W11: a part a row lacks is unknown, so the row is partly
  // known: the table says so in a Note column and the bar ends in a remainder marker.
  it("offers the same rows as a captioned table, with totals and unknown for a missing value", () => {
    render(
      <Bars
        ariaLabel="Programs"
        series={series}
        rows={[
          { key: "npm", label: "npm", values: { ok: 9, failed: 3 } },
          { key: "git", label: "git", values: { ok: 6 } },
        ]}
      />,
    );
    const toggle = screen.getByRole("button", { name: "View as table" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-pressed", "true");
    const table = screen.getByRole("table", { name: "Programs" });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Category", "Succeeded", "Failed", "Total", "Note"]);
    expect(within(within(table).getByRole("rowheader", { name: "npm" }).closest("tr")!).getAllByRole("cell").map((c) => c.textContent)).toEqual(["9", "3", "12", ""]);
    expect(within(within(table).getByRole("rowheader", { name: "git" }).closest("tr")!).getAllByRole("cell").map((c) => c.textContent)).toEqual(["6", "unknown", "6", "partly known; Failed: Not reported for this row"]);
    expect(screen.getByRole("group", { name: "Programs" })).toBeInTheDocument();
  });

  it("has no toggle without rows", () => {
    render(<Bars ariaLabel="x" series={series} rows={[]} />);
    expect(screen.queryByRole("button", { name: "View as table" })).not.toBeInTheDocument();
  });

  it("renders an empty state", () => {
    render(<Bars ariaLabel="x" series={series} rows={[]} emptyText="Nothing failed." />);
    expect(screen.getByText("Nothing failed.")).toBeInTheDocument();
  });

  // Phase 17 P5: an empty chart is a title and one line, not a legend over nothing.
  it("shows no legend or table toggle when empty", () => {
    render(<Bars ariaLabel="x" series={series} rows={[]} emptyText="Nothing failed." />);
    expect(screen.queryByRole("list", { name: "Legend" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View as table" })).not.toBeInTheDocument();
  });
  // Step 15.9: the Compare tab's share-of-total bars write shares, not counts.
  it("formats values, totals and table cells with the given format", () => {
    render(
      <Bars
        ariaLabel="Share of total"
        series={[{ id: "portal", label: "Customer portal", color: "var(--color-series-1)" }]}
        rows={[{ key: "portal", label: "Customer portal", values: { portal: 0.527 } }]}
        format={(value) => `${(value * 100).toFixed(1)}%`}
      />,
    );
    expect(screen.getByRole("button", { name: "Customer portal 52.7%" })).toHaveTextContent("52.7%");
    fireEvent.click(screen.getByRole("button", { name: "View as table" }));
    expect(within(screen.getByRole("table", { name: "Share of total" })).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["52.7%", "52.7%"]);
  });
});

// Step 10.17 G7 (check 1.8): stacked segments differ by more than colour.
describe("HorizontalBars patterns", () => {
  const stacked = [
    { id: "a", label: "Uncached", color: "var(--color-series-1)" },
    { id: "b", label: "Cache read", color: "var(--color-series-3)" },
    { id: "c", label: "Output", color: "var(--color-series-2)" },
  ];

  it("hatches every stacked series but the first, each differently", () => {
    const { container } = render(<Bars ariaLabel="Tokens" series={stacked} rows={[{ key: "m", label: "model", values: { a: 3, b: 2, c: 1 } }]} />);
    const images = ["a", "b", "c"].map((id) => (container.querySelector(`[data-segment="${id}"]`) as HTMLElement).style.backgroundImage);
    expect(images[0]).toBe("");
    expect(images[1]).not.toBe("");
    expect(images[2]).not.toBe("");
    expect(images[1]).not.toBe(images[2]);
  });

  it("keeps a single series solid", () => {
    const { container } = render(<Bars ariaLabel="One" series={[stacked[1]!]} rows={[{ key: "m", label: "model", values: { b: 2 } }]} />);
    expect((container.querySelector('[data-segment="b"]') as HTMLElement).style.backgroundImage).toBe("");
  });

  it("uses a series' own pattern when it names one (a status keeps it across charts)", () => {
    const { container } = render(
      <Bars
        ariaLabel="Status"
        series={[
          { id: "ok", label: "Succeeded", color: "var(--color-status-success)", pattern: "solid" },
          { id: "bad", label: "Failed", color: "var(--color-status-error)", pattern: "diagonal" },
        ]}
        rows={[{ key: "t", label: "tool", values: { ok: 1, bad: 1 } }]}
      />,
    );
    expect((container.querySelector('[data-segment="bad"]') as HTMLElement).style.backgroundImage).toContain("repeating-linear-gradient");
  });
});

// The renderer's half of the missing-data rule (charts-core.md §3.4): an
// unknown row is a gap with the word, a partly known row ends in a marker.
describe("HorizontalBars missing data", () => {
  const two = [
    { id: "a", label: "Cached", color: "var(--color-series-1)" },
    { id: "b", label: "Output", color: "var(--color-series-2)" },
  ];
  const model = bars({
    title: "Tokens by model",
    unit: "tokens",
    categoryLabel: "Model",
    series: two.map(({ id, label }) => ({ key: id, label })),
    rows: [
      { key: "full", label: "full", parts: [{ series: "a", datum: known(10) }, { series: "b", datum: known(5) }] },
      { key: "some", label: "some", parts: [{ series: "a", datum: known(10, { coverage: { known: 5, total: 5 } }) }, { series: "b", datum: partial(2, { coverage: { known: 2, total: 5 } }) }] },
      { key: "none", label: "none", parts: [{ series: "a", datum: unknown("No usage in the log") }, { series: "b", datum: unknown("No usage in the log") }] },
    ],
  });

  it("writes an unknown row as a gap with the word unknown, no segment and no figure", () => {
    const { container } = render(<HorizontalBars model={model} series={two} format={String} />);
    const row = screen.getByRole("button", { name: "none unknown" });
    expect(row.querySelector("[data-unknown]")).toHaveTextContent("unknown");
    expect(row.querySelectorAll("[data-segment]")).toHaveLength(0);
    expect(row.querySelector(".hbar-value")).toBeNull();
    expect(screen.getByRole("group", { name: "Tokens by model, 1 row unknown" })).toBeInTheDocument();
    expect(container.querySelectorAll("[data-partial]")).toHaveLength(1);
  });

  it("ends a partly known row in a remainder marker and says so in the table, with coverage", () => {
    const { container } = render(<HorizontalBars model={model} series={two} format={String} />);
    expect(container.querySelector('[data-partial="some"]')).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View as table" }));
    const some = within(screen.getByRole("table")).getByRole("rowheader", { name: "some" }).closest("tr")!;
    expect(within(some).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["10", "2", "12", "7 of 10 turns known", ""]);
    const none = within(screen.getByRole("table")).getByRole("rowheader", { name: "none" }).closest("tr")!;
    expect(within(none).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["unknown", "unknown", "unknown", "", "No usage in the log"]);
  });

  it("paints a row in its own color, takes its legend from the caller and says the total alone when asked", () => {
    const one = bars({ title: "Share", unit: "percent", categoryLabel: "Group", series: [{ key: "share", label: "Share" }], rows: [{ key: "g", label: "Group G", parts: [{ series: "share", datum: known(0.5) }] }], totalColumn: false });
    const { container } = render(
      <HorizontalBars model={one} series={[{ id: "share", label: "Share", color: "var(--color-series-1)" }]} rowColors={{ g: "var(--color-series-4)" }} legend={[{ id: "g", label: "Group G", color: "var(--color-series-4)" }]} partsInName={false} format={(v) => `${v * 100}%`} />,
    );
    expect((container.querySelector('[data-segment="share"]') as HTMLElement).style.backgroundColor).toBe("var(--color-series-4)");
    expect(within(screen.getByRole("list", { name: "Legend" })).getByText("Group G")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Group G 50%" })).toBeInTheDocument();
  });

  // A row's own pattern (like its own color) is how a one-series chart of
  // groups tells them apart by more than color (WCAG 1.4.1).
  it("draws each row's own pattern when rowPatterns names it, in the bar and the legend swatch", () => {
    const lone = [{ id: "share", label: "Share", color: "var(--color-series-1)" }];
    const model = valueBarsModel({ title: "x", series: lone, rows: ["a", "b", "c"].map((key) => ({ key, label: key, values: { share: 1 } })) });
    const legend: LegendItem[] = [
      { id: "a", label: "a", color: "red", pattern: "solid" },
      { id: "b", label: "b", color: "green", pattern: "diagonal" },
      { id: "c", label: "c", color: "blue", pattern: "dots" },
    ];
    const { container } = render(
      <HorizontalBars model={model} series={lone} format={String} rowColors={{ a: "red", b: "green", c: "blue" }} rowPatterns={{ a: "solid", b: "diagonal", c: "dots" }} legend={legend} />,
    );
    const image = (key: string) => (container.querySelector(`[data-bar="${key}"]`) as HTMLElement).style.backgroundImage;
    expect(image("a")).toBe("");
    expect(image("b")).toContain("repeating-linear-gradient");
    expect(image("c")).toContain("radial-gradient");
    const swatches = [...container.querySelectorAll(".chart-legend-swatch")] as HTMLElement[];
    expect(swatches.map((el) => el.style.backgroundImage === "")).toEqual([true, false, false]);
    expect(swatches[2]!.style.backgroundImage).toContain("radial-gradient");
  });
});
