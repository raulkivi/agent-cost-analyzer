// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { formatAmount, formatTick } from "../lib/cost/cost-format.js";
import { SeriesPalette } from "../lib/cost/series-colors.js";
import { chartLines, groupPriceMarkers, type ChartLine } from "../lib/cost/series-model.js";
import { PRICE_MARKER, sampleCostSeries } from "../test-support/cost-fixture.js";
import { costColumnsModel, costLinesModel, costLooks } from "../lib/cost/cost-time-model.js";
import { CostColumnsChart, CostLinesChart, gapLabelPlacement, labelPositions } from "./CostTimeChart.js";

const palette = new SeriesPalette(["portal", "billing", "tools"]);
const series = sampleCostSeries();
const lines = chartLines(series, { palette, unit: "AI_CREDITS" });
const markers = groupPriceMarkers([PRICE_MARKER, { ...PRICE_MARKER, channel: "anthropic-api", toVersionId: "anthropic-api:claude-sonnet-5.5:2026-10-07" }]);
const format = (value: number) => formatAmount(value, "AI_CREDITS");
const tick = (value: number) => formatTick(value, "AI_CREDITS");
// The width the chart assumes for the word "unknown".
const word7 = 7 * 6.6;

function renderChart(props: { lines?: ChartLine[]; emptyText?: string } = {}) {
  const shown = props.lines ?? lines;
  const model = costLinesModel({ title: "Cost over time by project", lines: shown, bucket: "week", unit: "AI_CREDITS", unitLabel: "AI Credits", markers });
  return render(<CostLinesChart model={model} format={format} formatTick={tick} looks={costLooks(shown)} markers={markers} {...(props.emptyText === undefined ? {} : { emptyText: props.emptyText })} />);
}

describe("CostTimeChart (plan §11.2)", () => {
  it("draws two to four series as lines with a legend and a direct label at each line's end", () => {
    const { container } = renderChart();
    expect(within(screen.getByRole("list", { name: "Legend" })).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Customer portal",
      "Billing service",
      "Internal tools",
    ]);
    expect(container.querySelectorAll("[data-direct-label]")).toHaveLength(3);
    expect(container.querySelectorAll("[data-line='tools'] path")).toHaveLength(2);
  });

  it("leaves a bucket with no known cost as a gap with a visible unknown band, never a 0", () => {
    const { container } = renderChart();
    const gaps = container.querySelectorAll("[data-gap]");
    expect(gaps).toHaveLength(1);
    expect(gaps[0]!.getAttribute("data-gap")).toBe("2026-W39");
    expect(within(gaps[0] as HTMLElement).getByText("unknown")).toBeInTheDocument();
  });

  it("shows the same figures as a table, with the gap as unknown and the price change in a row of its own", () => {
    renderChart();
    fireEvent.click(screen.getByRole("button", { name: "View as table" }));
    const table = screen.getByRole("table", { name: "Cost over time by project" });
    expect(within(table).getAllByRole("columnheader").map((header) => header.textContent)).toEqual([
      "Week",
      "Customer portal (AI Credits)",
      "Billing service (AI Credits)",
      "Internal tools (AI Credits)",
      "Coverage",
      // Ledger v2 4.3b: the chart core's table (charts-core.md §4) gives the reason for an unknown figure in a Note column.
      "Note",
    ]);
    const gapRow = within(table).getByRole("row", { name: /Week of Sep 21, 2026/ });
    expect(within(gapRow).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["39.00", "23.00", "unknown", "24 of 36 turns known", "Internal tools (AI Credits): no known cost for these turns"]);
    const first = within(table).getByRole("row", { name: /Week of Aug 3, 2026/ });
    expect(within(first).getAllByRole("cell")[0]).toHaveTextContent("38.00");
    expect(within(table).getByRole("row", { name: /Price change Oct 7, 2026/ })).toHaveTextContent(/claude-sonnet-5.5.*\$0.20.*\$0.10/);
  });

  it("reads each bucket by keyboard: arrows move a crosshair whose tooltip lists every series, Escape hides it", () => {
    renderChart();
    const plot = screen.getByRole("group", { name: /Cost over time by project/ });
    fireEvent.focus(plot);
    fireEvent.keyDown(plot, { key: "ArrowRight" });
    let tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveTextContent("Week of Aug 10, 2026");
    expect(tooltip).toHaveTextContent("Customer portal42.00");
    fireEvent.keyDown(plot, { key: "End" });
    expect(screen.getByRole("tooltip")).toHaveTextContent("Week of Nov 2, 2026");
    fireEvent.keyDown(plot, { key: "Home" });
    for (let index = 0; index < 7; index += 1) fireEvent.keyDown(plot, { key: "ArrowRight" });
    tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveTextContent("Internal toolsunknown");
    expect(tooltip).toHaveTextContent("0 of 12 turns known");
    fireEvent.keyDown(plot, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("puts each price change in the tab order, with old and new unit prices and the source on focus; Escape closes it", () => {
    renderChart();
    // The name is the visible tag (WCAG 2.5.3 label in name); the
    // description says the whole change, before and after.
    const marker = screen.getByRole("button", { name: "Price · claude-sonnet-5.5 −50%" });
    expect(marker).toHaveAccessibleDescription(/^Price change on Oct 7, 2026: claude-sonnet-5.5 .*cached input \$0.20 to \$0.10 per million tokens/);
    fireEvent.focus(marker);
    const tooltip = screen.getByRole("tooltip");
    expect(marker.getAttribute("aria-describedby")).toContain(tooltip.id);
    expect(within(tooltip).getAllByRole("row").map((row) => row.textContent)).toContain("Cached input$0.20$0.10−50%");
    expect(tooltip).toHaveTextContent("GitHub Copilot");
    expect(tooltip).toHaveTextContent("Anthropic API");
    expect(tooltip).toHaveTextContent("Sources: gh-pricing-table");
    expect(tooltip).toHaveTextContent("github-copilot:claude-sonnet-5.5:2026-10-07");
    // The sources, version and the way out sit in the muted footer (ChartTooltip).
    expect(tooltip.querySelector(".chart-tooltip-foot")).toHaveTextContent(/Sources: gh-pricing-table.*Price version:.*Escape closes/);
    fireEvent.keyDown(marker, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(marker.getAttribute("aria-describedby")?.split(" ")).not.toContain(tooltip.id);
  });

  it("draws a documented change as a solid hairline", () => {
    const { container } = renderChart();
    const line = container.querySelector("[data-marker='2026-10-07']");
    expect(line?.getAttribute("stroke-dasharray")).toBeNull();
  });

  it("draws one series as columns with a hatched cap on a partly covered bucket", () => {
    const tools = lines.find((line) => line.key === "tools")!;
    const model = costColumnsModel({ title: "Cost over time by project", line: tools, bucket: "week", unit: "AI_CREDITS", unitLabel: "AI Credits", markers });
    const { container } = render(<CostColumnsChart model={model} format={format} formatTick={tick} series={{ label: tools.label, color: tools.style.color }} markers={markers} />);
    expect(container.querySelectorAll("[data-column]").length).toBeGreaterThan(10);
    expect(container.querySelectorAll("[data-partial-cap]")).toHaveLength(1);
    expect(screen.queryByRole("list", { name: "Legend" })).not.toBeInTheDocument();
  });

  it("says so when there is nothing to draw", () => {
    renderChart({ lines: [] , emptyText: "No cost in this range." });
    expect(screen.getByText("No cost in this range.")).toBeInTheDocument();
  });
  it("spreads direct labels that end at the same height, inside the plot", () => {
    const placed = labelPositions([200, 200, 200], 10, 200, 32);
    expect([...placed].sort((a, b) => a - b)).toEqual([136, 168, 200]);
    expect(labelPositions([50, 120], 10, 200, 32)).toEqual([50, 120]);
  });

  describe("gapLabelPlacement", () => {
    const frame = { left: 40, top: 10, plotWidth: 300 };
    const word = 7 * 6.6;
    it("keeps the label above the plot outside a lane", () => {
      expect(gapLabelPlacement({ ...frame, rect: { x: 100, y: 0, width: 20 }, inLane: false })).toEqual({ x: 150, y: 4, anchor: "middle" });
    });
    it("centers the label inside a box wide enough, clear of its top edge", () => {
      const { x, y, anchor } = gapLabelPlacement({ ...frame, rect: { x: 100, y: 50, width: 80 }, inLane: true });
      expect(anchor).toBe("middle");
      expect(x).toBe(180);
      expect(y).toBeGreaterThan(10 + 50 + 11);
    });
    it("puts the label right of a box narrower than the word, with a gap", () => {
      const { x, anchor } = gapLabelPlacement({ ...frame, rect: { x: 100, y: 50, width: 20 }, inLane: true });
      expect(anchor).toBe("start");
      expect(x).toBeGreaterThanOrEqual(40 + 120 + 3);
    });
    it("puts the label left of a narrow box near the plot's right edge", () => {
      const { x, anchor } = gapLabelPlacement({ ...frame, rect: { x: 290 - 20, y: 50, width: 20 }, inLane: true });
      expect(anchor).toBe("end");
      expect(x).toBeLessThanOrEqual(40 + 270 - 3);
      expect(x - word).toBeGreaterThanOrEqual(40);
    });
    it("puts the label left of a narrow box when a marker line would cross it on the right", () => {
      // The word on the right would span 164 to 210.2; the marker stands at 200.
      const { x, anchor } = gapLabelPlacement({ ...frame, rect: { x: 100, y: 50, width: 20 }, inLane: true, avoid: [200] });
      expect(anchor).toBe("end");
      expect(x).toBeLessThanOrEqual(40 + 100 - 3);
    });
    it("keeps the label on the right when the marker line is clear of the word", () => {
      expect(gapLabelPlacement({ ...frame, rect: { x: 100, y: 50, width: 20 }, inLane: true, avoid: [214] }).anchor).toBe("start");
      expect(gapLabelPlacement({ ...frame, rect: { x: 100, y: 50, width: 20 }, inLane: true, avoid: [150] }).anchor).toBe("start");
    });
    it("counts a marker line within 2px of the word as crossing it", () => {
      expect(gapLabelPlacement({ ...frame, rect: { x: 100, y: 50, width: 20 }, inLane: true, avoid: [211] }).anchor).toBe("end");
    });
    it("keeps the label on the right when marker lines cross both sides", () => {
      expect(gapLabelPlacement({ ...frame, rect: { x: 100, y: 50, width: 20 }, inLane: true, avoid: [200, 110] }).anchor).toBe("start");
    });
    it("keeps the label on the right when the left side has no room in the plot", () => {
      expect(gapLabelPlacement({ ...frame, rect: { x: 10, y: 50, width: 20 }, inLane: true, avoid: [100] }).anchor).toBe("start");
    });
  });

  it("passes the marker lines to the gap labels, so a label beside its box is not crossed by one", () => {
    const { container } = renderChart();
    const label = container.querySelector("[data-unknown] text")!;
    const anchor = label.getAttribute("text-anchor");
    const x = Number(label.getAttribute("x"));
    const span = anchor === "start" ? [x, x + word7] : anchor === "end" ? [x - word7, x] : [x - word7 / 2, x + word7 / 2];
    const lines = [...container.querySelectorAll("line[data-marker]")].map((line) => Number(line.getAttribute("x1")));
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line < span[0]! - 2 || line > span[1]! + 2).toBe(true);
  });

  // Step 15.10 (plan §6.4 point 2): an observed change is a dashed marker,
  // named as observed and inferred, with its weeks in the tooltip and table.
  it("draws an observed change as a dashed marker with its own description and table row", async () => {
    const { observedMarkerGroups } = await import("../lib/cost/series-model.js");
    const observed = observedMarkerGroups([
      {
        kind: "observed",
        date: "2026-10-05",
        channel: "github-copilot",
        modelId: "gpt-5.5",
        direction: "above",
        percent: 12,
        weeks: [{ period: "2026-W41", start: "2026-10-05", end: "2026-10-11", turns: 20, billedAiCredits: 224, pricedAiCredits: 200, ratio: 1.12 }],
        priceVersionIds: ["v"],
        confidence: "inferred",
      },
    ]);
    const model = costLinesModel({ title: "Cost", lines, bucket: "week", unit: "AI_CREDITS", unitLabel: "AI Credits", markers: observed });
    const { container } = render(<CostLinesChart model={model} format={String} looks={costLooks(lines)} markers={observed} />);
    expect(container.querySelector("[data-marker='2026-10-05']")).toHaveClass("cost-marker-line-observed");
    const tag = screen.getByRole("button", { name: "Observed · gpt-5.5 +12%" });
    expect(tag).toHaveAccessibleDescription(/Observed on Oct 5, 2026: gpt-5\.5 on GitHub Copilot billed 12% above the price book.*Inferred, not documented/);
    fireEvent.focus(tag);
    expect(screen.getByRole("tooltip")).toHaveTextContent("2026-W41");
  });
});
