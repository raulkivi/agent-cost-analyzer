// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render } from "@testing-library/react";
import { layoutBars } from "@agent-cost-analyzer/charts-core";
import { checkBarsRenderer, contractBarsModel, contractFormat } from "@agent-cost-analyzer/charts-core/testing";
import { describe, expect, it } from "vitest";
import { barsFrame, HorizontalBars } from "./HorizontalBars.js";

const SERIES = [
  { id: "success", label: "Succeeded", color: "var(--color-status-success)" },
  { id: "error", label: "Failed", color: "var(--color-status-error)" },
  { id: "unknown", label: "Unknown", color: "var(--color-status-unknown)" },
];

// The renderer contract (charts-core.md §5) for the horizontal bars (W03 to
// W05, W07 to W09, W11 to W14, W20 to W23): rules D1 to D7 for the bars
// fixture, which has unknown parts, partial parts, gaps and a run of gaps.
describe("HorizontalBars under the renderer contract", () => {
  it("meets rules D1 to D7 for the bars fixture", async () => {
    const model = contractBarsModel();
    const layout = layoutBars(model, barsFrame());
    const violations = await checkBarsRenderer({
      model,
      layout,
      format: contractFormat,
      render: ({ model: drawn, format }) => {
        const { container } = render(<HorizontalBars model={drawn} series={SERIES} format={format} />);
        return {
          root: container,
          origin: { x: 0, y: 0 },
          showTable: () => {
            fireEvent.click(Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "View as table")!);
          },
        };
      },
    });
    expect(violations).toEqual([]);
  });
});
