// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render } from "@testing-library/react";
import { layoutPartition, partitionSummary, type PartitionModel } from "@agent-cost-analyzer/charts-core";
import { checkPartitionLayout, checkPartitionRenderer, contractFormat, contractPartitionModel } from "@agent-cost-analyzer/charts-core/testing";
import { describe, expect, it } from "vitest";
import { TwinChart } from "./chart-twin.js";
import { PartitionBar, PARTITION_FRAME } from "./partition-bar.js";

// The renderer contract (charts-core.md §5) for the chat view's system
// prompt bar (C02): rules D1 to D8 and the table twin over the core's
// standard fixture, with its unknown parts, a part of 0 and a remainder.

const nameOf = (model: PartitionModel) => {
  const { count, unknownCount } = partitionSummary(model);
  return `${model.title}, ${count} components${unknownCount > 0 ? `; ${unknownCount} components unknown` : ""}`;
};

describe("the system prompt bar under the renderer contract", () => {
  it("the layout meets L1 to L5, L8 and L9 in the frame the bar uses", () => {
    const model = contractPartitionModel();
    expect(checkPartitionLayout(model, layoutPartition(model, PARTITION_FRAME))).toEqual([]);
  });

  it("meets D1 to D8 and the table twin", async () => {
    const model = contractPartitionModel();
    const violations = await checkPartitionRenderer({
      model,
      layout: layoutPartition(model, PARTITION_FRAME),
      format: contractFormat,
      render: ({ model: drawn, format }) => {
        const { container } = render(
          <TwinChart model={drawn} format={format}>
            <PartitionBar model={drawn} name={nameOf(drawn)} shades={["red", "green", "blue"]} />
          </TwinChart>,
        );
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
