// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render } from "@testing-library/react";
import { layoutColumnsOverTime } from "@agent-cost-analyzer/charts-core";
import { checkColumnsRenderer, contractColumnsModel, contractFormat } from "@agent-cost-analyzer/charts-core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TREND_MARGIN, trendFrame, TrendColumns } from "./TrendColumns.js";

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

// The renderer contract (charts-core.md §5, task 4.2), first renderer: the
// dashboard's daily columns chart. The layout is the one the component draws
// from, rebuilt here from its exported frame.
describe("TrendColumns under the renderer contract", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([900, 300, 120])("meets rules D1 to D7 for the standard fixture at a container width of %i", async (width) => {
    stubContainerWidth(width);
    const model = contractColumnsModel();
    const layout = layoutColumnsOverTime(model, trendFrame(width, model));
    const violations = await checkColumnsRenderer({
      model,
      layout,
      format: contractFormat,
      render: ({ model: drawn, format }) => {
        const { container } = render(<TrendColumns model={drawn} format={format} />);
        return {
          root: container,
          origin: { x: TREND_MARGIN.left, y: TREND_MARGIN.top },
          showTable: () => {
            fireEvent.click(Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "View as table")!);
          },
        };
      },
    });
    expect(violations).toEqual([]);
  });
});
