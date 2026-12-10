// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render } from "@testing-library/react";
import { layoutLines } from "@agent-cost-analyzer/charts-core";
import { checkLinesRenderer, contractFormat, contractLinesModel } from "@agent-cost-analyzer/charts-core/testing";
import { describe, expect, it } from "vitest";
import { SPARKLINE_MARGIN, sparklineFrame, SparklineChart } from "./AiCreditsSparkline.js";

// The renderer contract (charts-core.md §5) for the AI Credits sparkline
// (W01): rules D1 to D7 for the lines fixture, which has unknown turns, a run
// of them, partial points, a dot and unknown first and last turns.
describe("the AI Credits sparkline under the renderer contract", () => {
  it("meets rules D1 to D7 for the lines fixture", async () => {
    const model = contractLinesModel();
    const layout = layoutLines(model, sparklineFrame());
    const violations = await checkLinesRenderer({
      model,
      layout,
      format: contractFormat,
      render: ({ model: drawn, format }) => {
        const { container } = render(<SparklineChart model={drawn} format={format} />);
        return {
          root: container,
          origin: { x: SPARKLINE_MARGIN, y: SPARKLINE_MARGIN },
          showTable: () => {
            fireEvent.click(Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "View as table")!);
          },
        };
      },
    });
    expect(violations).toEqual([]);
  });
});
