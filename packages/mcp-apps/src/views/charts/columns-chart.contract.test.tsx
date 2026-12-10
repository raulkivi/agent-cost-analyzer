// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render } from "@testing-library/react";
import { columnsOverTimeSummary, type ColumnsOverTimeModel } from "@agent-cost-analyzer/charts-core";
import { checkColumnsLayout, checkColumnsRenderer, contractColumnsModel, contractFormat } from "@agent-cost-analyzer/charts-core/testing";
import { describe, expect, it } from "vitest";
import { costSpec } from "../cost-over-time/CostChart.js";
import { FailedPerDayPanel } from "../audit/FailedPerDayChart.js";
import { TURN_SPEC } from "../session-cost/TurnChart.js";
import { TwinChart } from "./chart-twin.js";
import { ColumnsChart, columnsLayoutFor, type ColumnsSpec } from "./columns-chart.js";
import { DAILY_SPEC } from "./daily-spec.js";

// The renderer contract (charts-core.md §5) for the chat views' columns
// charts (C01, C03, C04, C05): rules D1 to D8 and the table twin, over the
// core's standard fixture of known, partly known, unknown and idle periods,
// with each chart's own view box and frame.

// What a view writes as the name: the chart, its size and how many periods are unknown.
const nameOf = (model: ColumnsOverTimeModel) => {
  const { count, unknownCount } = columnsOverTimeSummary(model);
  return `${model.title}, ${count} periods${unknownCount > 0 ? `; ${unknownCount} periods unknown` : ""}`;
};
const titleOf = () => "figure";

const showTable = (container: HTMLElement) => () => {
  fireEvent.click(Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "View as table")!);
};

const plain: [string, ColumnsSpec][] = [
  ["C01 turn chart", TURN_SPEC],
  ["C03 daily chart", DAILY_SPEC],
  ["C04 cost chart", costSpec(36)],
];

describe("the chat columns charts under the renderer contract", () => {
  it.each(plain)("%s: the layout meets L1 to L5", (_name, spec) => {
    const model = contractColumnsModel();
    expect(checkColumnsLayout(model, columnsLayoutFor(model, spec))).toEqual([]);
  });

  it.each(plain)("%s meets D1 to D8 and the table twin", async (_name, spec) => {
    const model = contractColumnsModel();
    const violations = await checkColumnsRenderer({
      model,
      layout: columnsLayoutFor(model, spec),
      format: contractFormat,
      render: ({ model: drawn, format }) => {
        const { container } = render(
          <TwinChart model={drawn} format={format}>
            <ColumnsChart model={drawn} format={format} spec={spec} name={nameOf(drawn)} slotTitle={titleOf} />
          </TwinChart>,
        );
        return { root: container, origin: { x: spec.left, y: spec.top }, showTable: showTable(container) };
      },
    });
    expect(violations).toEqual([]);
  });

  it("C05 failed calls per day meets D1 to D8 and the table twin, toggle in the section head", async () => {
    const model = contractColumnsModel();
    const violations = await checkColumnsRenderer({
      model,
      layout: columnsLayoutFor(model, DAILY_SPEC),
      format: contractFormat,
      render: ({ model: drawn, format }) => {
        const { container } = render(<FailedPerDayPanel model={drawn} format={format} name={nameOf(drawn)} slotTitle={titleOf} />);
        return { root: container, origin: { x: DAILY_SPEC.left, y: DAILY_SPEC.top }, showTable: showTable(container) };
      },
    });
    expect(violations).toEqual([]);
  });

  it("writes the columns' tooltips in the periods' order, an unknown period where it sits", () => {
    const model = contractColumnsModel();
    const spec = DAILY_SPEC;
    const titles = (container: HTMLElement) => Array.from(container.querySelectorAll("title")).map((node) => node.textContent);
    const { container } = render(<ColumnsChart model={model} format={contractFormat} spec={spec} name="chart" slotTitle={(_slot, index) => `period ${index}`} />);
    const order = titles(container).map((title) => Number(title!.replace("period ", "")));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});
