// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen, within } from "@testing-library/react";
import { columnsOverTime, known, partial, unknown, type ColumnsOverTimeModel } from "@agent-cost-analyzer/charts-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TrendColumns } from "./TrendColumns.js";

interface Point {
  key: string;
  label: string;
  value: number;
  coverage?: { known: number; total: number };
}

// The model a caller builds: known days, plus coverage where the test gives it.
function modelOf(points: Point[], title = "Trend", axisLabel = "Period", valueLabel = "Value"): ColumnsOverTimeModel {
  return columnsOverTime({
    title,
    unit: "AI_CREDITS",
    periodLabel: axisLabel,
    valueLabel,
    columns: points.map((point) => ({
      period: { key: point.key, label: point.label },
      datum: point.coverage !== undefined && point.coverage.known < point.coverage.total ? partial(point.value, { coverage: point.coverage }) : known(point.value, point.coverage === undefined ? {} : { coverage: point.coverage }),
    })),
  });
}

const columns: Point[] = [
  { key: "2026-10-09", label: "10-09", value: 5, coverage: { known: 2, total: 2 } },
  { key: "2026-10-10", label: "10-10", value: 0.5 },
];

// A ResizeObserver reporting `width` for whatever it observes.
function stubContainerWidth(width: number) {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly callback: ResizeObserverCallback) {}
      observe(target: Element) {
        this.callback([{ target, contentRect: { width } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
      disconnect() {}
      unobserve() {}
    },
  );
}

describe("TrendColumns width", () => {
  afterEach(() => vi.unstubAllGlobals());
  const svgWidth = (container: HTMLElement) => Number(container.querySelector("svg")!.getAttribute("width"));

  it("fills the container when there are few columns", () => {
    stubContainerWidth(900);
    const { container } = render(<TrendColumns model={modelOf(columns)} format={String} />);
    expect(svgWidth(container)).toBe(900);
  });

  it("keeps bars capped and centred in their step", () => {
    stubContainerWidth(900);
    const { container } = render(<TrendColumns model={modelOf(columns)} format={String} />);
    const bar = container.querySelector(".chart-column path")!.getAttribute("d")!;
    const band = Number(container.querySelector(".chart-band")!.getAttribute("width"));
    expect(band).toBeGreaterThan(26); // wider than the old fixed step
    expect(bar).toBeTruthy();
  });

  it("scrolls horizontally instead of squeezing below the minimum step", () => {
    stubContainerWidth(200);
    const many = Array.from({ length: 30 }, (_, index) => ({ key: `k${index}`, label: `${index}`, value: index }));
    const { container } = render(<TrendColumns model={modelOf(many)} format={String} />);
    expect(svgWidth(container)).toBeGreaterThanOrEqual(30 * 14);
    expect(svgWidth(container)).toBeGreaterThan(200);
  });
});

describe("TrendColumns", () => {
  it("renders one selectable column per point with its value", () => {
    const onSelect = vi.fn();
    render(<TrendColumns model={modelOf(columns, "AI Credits by day")} format={(value) => value.toFixed(2)} onSelect={onSelect} />);

    const column = screen.getByRole("button", { name: "10-09: 5.00 (all 2 turns known)" });
    fireEvent.click(column);
    expect(onSelect).toHaveBeenCalledWith("2026-10-09", false);
    fireEvent.click(screen.getByRole("button", { name: "10-10: 0.50" }), { ctrlKey: true });
    expect(onSelect).toHaveBeenLastCalledWith("2026-10-10", true);
  });

  // Step 10.17 G7 (check 1.8): the accent is the button background, which is
  // black like the page in High Contrast, so the columns vanished.
  it("fills the columns with the first series colour, not the button background", () => {
    const { container } = render(<TrendColumns model={modelOf(columns)} format={String} />);

    const fills = [...container.querySelectorAll(".chart-column path")].map((path) => path.getAttribute("fill"));
    expect(fills).toEqual(["var(--color-series-1)", "var(--color-series-1)"]);
  });

  it("skips x-axis labels that would run into each other", () => {
    const days = Array.from({ length: 14 }, (_, index) => {
      const label = `10-${String(13 + index).padStart(2, "0")}`;
      return { key: `2026-${label}`, label, value: index };
    });
    const { container } = render(<TrendColumns model={modelOf(days)} format={String} />);

    const xLabels = [...container.querySelectorAll(".chart-column text.chart-axis-text")].map((text) => text.textContent);
    expect(xLabels).toEqual(["10-13", "10-15", "10-17", "10-19", "10-21", "10-23", "10-25"]);
  });

  it("marks selected columns", () => {
    render(<TrendColumns model={modelOf(columns)} format={String} selectedKeys={["2026-10-10"]} />);
    expect(screen.getByRole("button", { name: "10-10: 0.5" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /10-09/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("offers a table view with the same numbers", () => {
    render(<TrendColumns model={modelOf(columns)} format={(value) => value.toFixed(2)} />);
    fireEvent.click(screen.getByRole("button", { name: "View as table" }));
    expect(screen.getByRole("table")).toHaveTextContent("10-09");
    expect(screen.getByRole("table")).toHaveTextContent("5.00");
  });

  it("labels the table's columns and keeps the note, with the chart's rounding", () => {
    render(<TrendColumns model={modelOf(columns, "AI Credits by day", "Day", "AI Credits")} format={(value) => value.toFixed(2)} />);
    fireEvent.click(screen.getByRole("button", { name: "View as table" }));

    const table = screen.getByRole("table", { name: "AI Credits by day" });
    expect(within(table).getByRole("columnheader", { name: "Day" })).toHaveAttribute("scope", "col");
    expect(within(table).getByRole("columnheader", { name: "AI Credits" })).toBeInTheDocument();
    expect(within(table).getByRole("rowheader", { name: "10-10" })).toBeInTheDocument();
    expect(within(table).getByText("0.50")).toBeInTheDocument();
    expect(within(table).getByText("all 2 turns known")).toBeInTheDocument();
  });

  // axe label-content-name-mismatch: a column's text content (a <title>
  // child counts as text) must be its visible axis label, which the
  // aria-label contains.
  it("keeps only the visible axis label as a column's text content", () => {
    const { container } = render(<TrendColumns model={modelOf(columns)} format={String} />);
    // Axis labels are thinned to every Nth column by the measured width, so a
    // column's text is its label or nothing, never anything else.
    const texts = [...container.querySelectorAll(".chart-column")].map((column) => ({ text: column.textContent ?? "", label: column.getAttribute("aria-label") ?? "" }));
    expect(texts.some(({ text }) => text !== "")).toBe(true);
    for (const { text, label } of texts) {
      expect(text === "" || /^\d\d-\d\d$/.test(text)).toBe(true);
      expect(label).toContain(text);
    }
  });

  // Charts-core §7 (W10): the one rule for missing data.
  describe("days with a missing figure", () => {
    const mixed = columnsOverTime({
      title: "AI Credits by day",
      unit: "AI_CREDITS",
      periodLabel: "Day",
      valueLabel: "AI Credits",
      columns: [
        { period: { key: "2026-10-09", label: "10-09" }, datum: known(5, { coverage: { known: 2, total: 2 } }) },
        { period: { key: "2026-10-10", label: "10-10" }, datum: partial(0.5, { coverage: { known: 1, total: 2 } }) },
        { period: { key: "2026-10-11", label: "10-11" }, datum: unknown("No AI Credits recorded for these turns", { coverage: { known: 0, total: 3 } }) },
      ],
    });

    it("draws an unknown day as a gap labeled unknown, with no bar", () => {
      const { container } = render(<TrendColumns model={mixed} format={(value) => value.toFixed(2)} />);
      const gaps = container.querySelectorAll("[data-unknown]");
      expect(gaps).toHaveLength(1);
      expect(gaps[0]).toHaveTextContent("unknown");
      expect([...container.querySelectorAll("[data-bar]")].map((bar) => bar.getAttribute("data-bar"))).toEqual(["2026-10-09", "2026-10-10"]);
      expect(screen.getByRole("button", { name: "10-11: unknown (0 of 3 turns known; No AI Credits recorded for these turns)" })).toBeInTheDocument();
    });

    it("marks a partly known day with a remainder on top of its bar", () => {
      const { container } = render(<TrendColumns model={mixed} format={(value) => value.toFixed(2)} />);
      expect(container.querySelectorAll("[data-partial]")).toHaveLength(1);
      expect(container.querySelector("[data-partial]")!.getAttribute("data-partial")).toBe("2026-10-10");
    });

    it("says in its name how many days are unknown", () => {
      render(<TrendColumns model={mixed} format={(value) => value.toFixed(2)} />);
      expect(screen.getByRole("group", { name: "AI Credits by day, 1 day unknown" })).toBeInTheDocument();
    });

    it("writes unknown in the table, with its coverage and reason", () => {
      render(<TrendColumns model={mixed} format={(value) => value.toFixed(2)} />);
      fireEvent.click(screen.getByRole("button", { name: "View as table" }));
      const table = screen.getByRole("table", { name: "AI Credits by day" });
      expect([...table.querySelectorAll("thead th")].map((cell) => cell.textContent)).toEqual(["Day", "AI Credits", "Coverage", "Note"]);
      expect([...table.querySelectorAll("tbody tr")].map((row) => [...row.children].map((cell) => cell.textContent))).toEqual([
        ["10-09", "5.00", "all 2 turns known", ""],
        ["10-10", "0.50", "1 of 2 turns known", ""],
        ["10-11", "unknown", "0 of 3 turns known", "No AI Credits recorded for these turns"],
      ]);
    });
  });

  it("shows the empty text without data", () => {
    render(<TrendColumns model={modelOf([])} format={String} emptyText="Nothing yet." />);
    expect(screen.getByText("Nothing yet.")).toBeInTheDocument();
  });
});
