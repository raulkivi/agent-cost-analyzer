// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render } from "@testing-library/react";
import { layoutColumnsOverTime, type ColumnsOverTimeModel } from "@agent-cost-analyzer/charts-core";
import { checkColumnsRenderer, contractColumnsModel, contractFormat, contractMarkedColumnsModel } from "@agent-cost-analyzer/charts-core/testing";
import { describe, expect, it } from "vitest";
import { costColumnsGeometry, CostColumnsChart } from "./CostTimeChart.js";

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
