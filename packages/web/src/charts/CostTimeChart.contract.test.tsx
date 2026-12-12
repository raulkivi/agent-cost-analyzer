// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen } from "@testing-library/react";
import { layoutColumnsOverTime, layoutLines, lines, type ColumnsOverTimeModel, type LinesModel } from "@agent-cost-analyzer/charts-core";
import { checkColumnsRenderer, checkLinesRenderer, contractColumnsModel, contractFormat, contractLinesModel, contractMarkedColumnsModel } from "@agent-cost-analyzer/charts-core/testing";
import { describe, expect, it } from "vitest";
import { costColumnsGeometry, CostColumnsChart, costLinesGeometry, CostLinesChart } from "./CostTimeChart.js";

// The renderer contract (charts-core.md §5) for the cost-over-time charts.
// jsdom measures no width, so the chart lays out at its fallback width.
const showTable = (container: HTMLElement) => () => {
  fireEvent.click(Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "View as table")!);
};

// W15: one series as columns with price markers.
async function columnsViolations(model: ColumnsOverTimeModel, spoil: (root: HTMLElement) => void = () => {}): Promise<string[]> {
  const geometry = costColumnsGeometry(undefined);
  return checkColumnsRenderer({
    model,
    layout: layoutColumnsOverTime(model, geometry.frame),
    format: contractFormat,
    render: ({ model: drawn, format }) => {
      const { container } = render(<CostColumnsChart model={drawn} format={format} series={{ label: "Customer portal", color: "var(--color-series-1)" }} />);
      spoil(container);
      return { root: container, origin: { x: geometry.margin.left, y: geometry.margin.top }, showTable: showTable(container) };
    },
  });
}

describe("CostColumnsChart (W15) under the renderer contract", () => {
  it("meets the rules for the columns fixture", async () => {
    expect(await columnsViolations(contractColumnsModel())).toEqual([]);
  });

  it("meets the rules for the columns fixture with price markers", async () => {
    expect(await columnsViolations(contractMarkedColumnsModel())).toEqual([]);
  });

  // A wrong renderer for rule D9: a marker's hairline left out.
  it("fires D9 when a marker is not drawn", async () => {
    const dropMarker = (root: HTMLElement) => root.querySelector("[data-marker]")!.remove();
    expect(await columnsViolations(contractMarkedColumnsModel(), dropMarker)).toEqual(["D9: 2 [data-marker] elements for 3 markers"]);
  });
});

// W16 to W19: lines, one series or several, with markers and a reference line.
const LOOKS = { a: { label: "Customer portal", color: "var(--color-series-1)" }, b: { label: "Billing", color: "var(--color-series-2)" } };

async function linesViolations(model: LinesModel, options: { compact?: boolean; directLabels?: boolean } = {}): Promise<string[]> {
  const geometry = costLinesGeometry(model, undefined, options);
  return checkLinesRenderer({
    model,
    layout: layoutLines(model, geometry.frame),
    format: contractFormat,
    render: ({ model: drawn, format }) => {
      const { container } = render(<CostLinesChart model={drawn} format={format} looks={LOOKS} {...options} />);
      return { root: container, origin: { x: geometry.margin.left, y: geometry.margin.top }, showTable: showTable(container) };
    },
  });
}

// Two series over the lines fixture's periods, with a marker and a reference line.
function costLines(): LinesModel {
  const base = contractLinesModel();
  const first = base.series[0]!;
  return lines({
    title: "Cost over time, 2 projects",
    unit: base.unit,
    periodLabel: "Week",
    periods: base.periods,
    series: [
      { key: "a", label: "Customer portal", data: first.data },
      { key: "b", label: "Billing", data: [...first.data].reverse() },
    ],
    referenceLines: [{ key: "base", value: 3, label: "Base period" }],
    markers: [{ key: "marker-x", position: 1.5, label: "Price change", description: "cheaper", kind: "documented" }],
    coverageBy: "period",
  });
}

describe("CostLinesChart (W16 to W19) under the renderer contract", () => {
  it("meets the rules for the lines fixture as one series with a direct label (W16)", async () => {
    const base = contractLinesModel();
    const model = lines({ title: base.title, unit: base.unit, periodLabel: "Week", periods: base.periods, series: [{ ...base.series[0]!, key: "a" }] });
    expect(await linesViolations(model, { directLabels: true })).toEqual([]);
  });

  it("meets the rules for two series with a marker and a reference line (W17, W19)", async () => {
    expect(await linesViolations(costLines())).toEqual([]);
  });
});

// W18: a compact small multiple. It has no table of its own (the small
// multiples share one), so rule D6 is checked on the shared table instead.
describe("CostLinesChart compact (W18) under the renderer contract", () => {
  const base = contractLinesModel();
  const panel = lines({ title: "Customer portal, weekly, AI Credits", unit: base.unit, periodLabel: "Week", periods: base.periods, series: [{ ...base.series[0]!, key: "a" }] });

  it("meets rules D1 to D5 and D7 to D9", async () => {
    const violations = await linesViolations(panel, { compact: true });
    expect(violations.filter((line) => !line.startsWith("D6"))).toEqual([]);
  });

  // Charts-core §7 (W18): compact charts write "unknown" too, inside the plot.
  it("writes unknown over each gap, inside the plot", () => {
    const geometry = costLinesGeometry(panel, undefined, { compact: true });
    const { container } = render(<CostLinesChart model={panel} format={contractFormat} looks={LOOKS} compact />);
    const words = Array.from(container.querySelectorAll("[data-unknown] text"));
    expect(words.length).toBeGreaterThan(0);
    for (const word of words) {
      expect(word.textContent).toBe("unknown");
      expect(Number(word.getAttribute("y"))).toBeGreaterThan(geometry.margin.top);
    }
  });
});

// W19: a line that starts at its base period draws nothing before it: no gap
// marker, no "unknown", and the tooltip leaves the series out there.
describe("CostLinesChart with a late start (W19) under the renderer contract", () => {
  const base = costLines();
  const start = 4;
  const late = lines({ ...base, series: [base.series[0]!, { ...base.series[1]!, start }] });

  it("meets rules D1 to D9", async () => {
    expect(await linesViolations(late)).toEqual([]);
  });

  it("puts no gap marker before the start and leaves the series out of the tooltip there", () => {
    const { container, getByRole } = render(<CostLinesChart model={late} format={contractFormat} looks={LOOKS} />);
    const layout = layoutLines(late, costLinesGeometry(late, undefined).frame);
    expect(layout.gaps.filter((gap) => gap.series === "b").every((gap) => gap.from >= start)).toBe(true);
    expect(container.querySelectorAll("[data-unknown]")).toHaveLength(layout.gaps.length);
    const plot = getByRole("group", { name: /Cost over time, 2 projects/ });
    const rows = () => Array.from(container.querySelectorAll(".cost-tooltip .chart-tooltip-row")).map((row) => row.textContent ?? "");
    fireEvent.focus(plot);
    expect(rows().some((row) => row.includes("Billing"))).toBe(false);
    expect(rows().some((row) => row.includes("Customer portal"))).toBe(true);
    for (let step = 0; step < start; step += 1) fireEvent.keyDown(plot, { key: "ArrowRight" });
    expect(rows().some((row) => row.includes("Billing"))).toBe(true);
  });
});

// Ledger v2 step 10 (ChartTooltip): the crosshair's tooltip is a title, a row
// per series and a muted footer with the coverage; the focusable plot opens it
// and Escape or blur closes it. The plot is the chart's one tab stop, and the
// arrow keys move the crosshair, so no mark needs a stop of its own.
describe("CostLinesChart tooltip", () => {
  let root: HTMLElement;
  const plot = () => root.querySelector<HTMLElement>(".cost-chart-plot")!;
  const open = () => {
    const base = contractLinesModel();
    root = render(<CostLinesChart model={base} format={contractFormat} looks={LOOKS} />).container;
    fireEvent.focus(plot());
    return screen.getByRole("tooltip");
  };

  it("has a title, a row per series and a footer with the coverage", () => {
    const tooltip = open();
    expect(tooltip.querySelector(".chart-tooltip-title")).not.toBeEmptyDOMElement();
    expect(tooltip.querySelectorAll(".chart-tooltip-row").length).toBeGreaterThan(0);
    expect(tooltip.querySelector(".chart-tooltip-foot")).toHaveTextContent(/^Coverage:/);
  });

  it("is the plot's description while open and has a tab stop on the plot only", () => {
    const tooltip = open();
    expect(plot().getAttribute("aria-describedby")).toBe(tooltip.id);
    expect(plot()).toHaveAttribute("tabindex", "0");
  });

  it("closes on Escape and on blur", () => {
    open();
    fireEvent.keyDown(plot(), { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.focus(plot());
    fireEvent.blur(plot());
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });
});
