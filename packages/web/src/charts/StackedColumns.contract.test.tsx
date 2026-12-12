// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen } from "@testing-library/react";
import { layoutColumnsOverTime } from "@agent-cost-analyzer/charts-core";
import { checkColumnsRenderer, contractFormat, contractStackedModel } from "@agent-cost-analyzer/charts-core/testing";
import { describe, expect, it } from "vitest";
import { outcomeColumnsModel } from "../lib/outcome-columns-model.js";
import { STACKED_MARGIN, stackedFrame, StackedColumns } from "./StackedColumns.js";

// The renderer contract (charts-core.md §5) for the stacked columns of
// tool-call outcomes (W02, W06): the same rules D1 to D7 as the daily columns.
describe("StackedColumns under the renderer contract", () => {
  it("meets rules D1 to D7 for the stacked fixture: unknown parts, partial parts, gaps, a run of gaps", async () => {
    const model = contractStackedModel();
    const layout = layoutColumnsOverTime(model, stackedFrame(model));
    const violations = await checkColumnsRenderer({
      model,
      layout,
      format: contractFormat,
      render: ({ model: drawn, format }) => {
        const { container } = render(<StackedColumns model={drawn} format={format} />);
        return {
          root: container,
          origin: { x: STACKED_MARGIN.left, y: STACKED_MARGIN.top },
          showTable: () => {
            fireEvent.click(Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "View as table")!);
          },
        };
      },
    });
    expect(violations).toEqual([]);
  });
});

// Ledger v2 step 10 (ChartTooltip): a title, value rows and a muted footer; it
// opens on hover and keyboard focus and Escape or blur closes it. The columns
// keep their own tab stop (one per column, as before): a roving stop would
// move the arrow-key reading the chart does not have today.
describe("StackedColumns tooltip", () => {
  const zero = { success: 0, error: 0, interrupted: 0, denied: 0, unknown: 0 };
  const model = () => outcomeColumnsModel({ title: "Tool outcomes", periodLabel: "Turn", columns: [{ key: "0", label: "0", counts: { ...zero, success: 1, error: 9 } }, { key: "1", label: "1", counts: zero }] });
  const column = () => screen.getByRole("button", { name: /^Turn 0:/ });

  it("has a title, value rows and a footer naming the unit", () => {
    render(<StackedColumns model={model()} format={String} />);
    fireEvent.focus(column());
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip.querySelector(".chart-tooltip-title")).toHaveTextContent("Turn 0");
    expect(tooltip.querySelectorAll(".chart-tooltip-row")).toHaveLength(2);
    expect(tooltip.querySelector(".chart-tooltip-foot")).toHaveTextContent("Tool calls");
  });

  it("opens on keyboard focus and describes the focused column", () => {
    render(<StackedColumns model={model()} format={String} />);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.focus(column());
    expect(column().getAttribute("aria-describedby")).toBe(screen.getByRole("tooltip").id);
  });

  it("closes on Escape and on blur", () => {
    render(<StackedColumns model={model()} format={String} />);
    fireEvent.focus(column());
    fireEvent.keyDown(column(), { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(column()).not.toHaveAttribute("aria-describedby");
    fireEvent.focus(column());
    fireEvent.blur(column());
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("opens on hover and closes when the pointer leaves", () => {
    render(<StackedColumns model={model()} format={String} />);
    fireEvent.mouseEnter(column());
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.mouseLeave(column());
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("states that no tool calls were made in a column with none", () => {
    render(<StackedColumns model={model()} format={String} />);
    fireEvent.focus(screen.getByRole("button", { name: /^Turn 1:/ }));
    expect(screen.getByRole("tooltip")).toHaveTextContent("No tool calls");
  });
});
