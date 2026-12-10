// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render } from "@testing-library/react";
import { layoutWaterfall, type WaterfallModel } from "@agent-cost-analyzer/charts-core";
import { checkWaterfallLayout, checkWaterfallRenderer, contractFormat, contractKnownWaterfallModel, contractWaterfallModel } from "@agent-cost-analyzer/charts-core/testing";
import { describe, expect, it } from "vitest";
import { WATERFALL_FRAME, WATERFALL_MARGIN, WaterfallChart } from "./waterfall-chart.js";

// The renderer contract (charts-core.md §5) for the chat cost-change
// waterfall (W24 in the chat views): rules D1 to D8 for a walk with a partly
// known total, unknown effects and an effect that cannot be placed, and for
// a fully known walk as the view draws today.
async function violationsOf(model: WaterfallModel, spoil: (root: HTMLElement) => void = () => {}): Promise<string[]> {
  return checkWaterfallRenderer({
    model,
    layout: layoutWaterfall(model, WATERFALL_FRAME),
    format: contractFormat,
    render: ({ model: drawn, format }) => {
      const { container } = render(<WaterfallChart model={drawn} format={format} />);
      spoil(container);
      return {
        root: container,
        origin: { x: WATERFALL_MARGIN.left, y: WATERFALL_MARGIN.top },
        showTable: () => {
          fireEvent.click(Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "View as table")!);
        },
      };
    },
  });
}

describe("the chat waterfall under the renderer contract", () => {
  it.each([
    ["with missing data", contractWaterfallModel],
    ["fully known", contractKnownWaterfallModel],
  ])("the layout meets L1 to L5 and L8 (%s)", (_name, fixture) => {
    const model = fixture();
    expect(checkWaterfallLayout(model, layoutWaterfall(model, WATERFALL_FRAME))).toEqual([]);
  });

  it("meets D1 to D8 for the fixture with missing data", async () => {
    expect(await violationsOf(contractWaterfallModel())).toEqual([]);
  });

  it("meets D1 to D8 for a fully known walk", async () => {
    expect(await violationsOf(contractKnownWaterfallModel())).toEqual([]);
  });

  // The waterfall's own form of D7: an effect written as the plain formatter output, without its sign.
  it("fires D7 when an effect is written without its sign", async () => {
    const unsigned = (root: HTMLElement) => {
      root.querySelector('[data-value="usage"]')!.textContent = contractFormat(4.13);
    };
    expect(await violationsOf(contractKnownWaterfallModel(), unsigned)).toEqual(['D7: "4.13 cr" is not the formatter\'s output for a value of the layout']);
  });
});
