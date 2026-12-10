// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render } from "@testing-library/react";
import { layoutBars, type BarsModel } from "@agent-cost-analyzer/charts-core";
import { checkBarsRenderer, contractBarsModel, contractFormat, contractReferenceBarsModel } from "@agent-cost-analyzer/charts-core/testing";
import { describe, expect, it } from "vitest";
import { replayBarsFrame, ReplayBarsChart } from "./ReplayCompareBars.js";

// The renderer contract (charts-core.md §5) for the replay comparison bars
// (W26): rules D1 to D8, for the plain bars fixture and for the one with a
// reference line, partly known and unknown rows.
async function violationsOf(model: BarsModel): Promise<string[]> {
  return checkBarsRenderer({
    model,
    layout: layoutBars(model, replayBarsFrame()),
    format: contractFormat,
    render: ({ model: drawn, format }) => {
      const { container } = render(<ReplayBarsChart model={drawn} format={format} />);
      return {
        root: container,
        origin: { x: 0, y: 0 },
        showTable: () => {
          fireEvent.click(Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "View as table")!);
        },
      };
    },
  });
}

describe("ReplayBarsChart under the renderer contract", () => {
  it("meets the rules for the bars fixture", async () => {
    expect(await violationsOf(contractBarsModel())).toEqual([]);
  });

  it("meets the rules for the bars fixture with a reference line", async () => {
    expect(await violationsOf(contractReferenceBarsModel())).toEqual([]);
  });
});
