// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render } from "@testing-library/react";
import { layoutColumnsOverTime } from "@agent-cost-analyzer/charts-core";
import { checkColumnsRenderer, contractFormat, contractStackedModel } from "@agent-cost-analyzer/charts-core/testing";
import { describe, expect, it } from "vitest";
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
