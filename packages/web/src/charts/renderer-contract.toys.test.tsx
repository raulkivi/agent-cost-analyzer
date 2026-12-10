// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { layoutColumnsOverTime, toTable, type ColumnsLayout, type ColumnsOverTimeModel, type ValueFormatter } from "@agent-cost-analyzer/charts-core";
import { checkColumnsRenderer, contractColumnsModel, contractFormat, contractStackedModel } from "@agent-cost-analyzer/charts-core/testing";
import { describe, expect, it } from "vitest";

// The contract has teeth: a minimal correct renderer passes it, and each
// toy below breaks exactly one rule and must fail exactly that rule. A
// renderer that cannot fail is not a test (architecture-plan.md, "Open/closed").

type Fault = "skipsGap" | "barForUnknown" | "noTable" | "wrongName" | "formatsItself" | "noRemainder" | "misplacedGap" | "noWord" | "wrongTable" | "wrongCaption";

const MARGIN = 10;

function ToyColumns({ model, layout, format, fault }: { model: ColumnsOverTimeModel; layout: ColumnsLayout; format: ValueFormatter; fault?: Fault }) {
  const [showTable, setShowTable] = useState(false);
  const table = toTable(model, format);
  const unknownCount = layout.slots.filter((slot) => slot.kind === "unknown").length;
  const name = fault === "wrongName" ? model.title : unknownCount > 0 ? `${model.title}, ${unknownCount} days unknown` : model.title;
  const gaps = fault === "skipsGap" ? [] : layout.gaps;
  return (
    <div>
      {fault !== "noTable" && (
        <button type="button" onClick={() => setShowTable((current) => !current)}>
          View as table
        </button>
      )}
      {showTable && fault !== "noTable" ? (
        <table>
          <caption>{fault === "wrongCaption" ? "Chart" : table.caption}</caption>
          <thead>
            <tr>
              <th>{table.rowHeader}</th>
              {table.columns.map((column) => (
                <th key={column}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.header}</th>
                {row.cells.map((cell, index) => (
                  <td key={index}>{fault === "wrongTable" && cell.state === "unknown" ? "0.00 cr" : cell.text}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <svg data-chart="columns-over-time" aria-label={name} width={layout.width + 2 * MARGIN} height={layout.height + 2 * MARGIN}>
          {layout.ticks.map((tick) => (
            <text key={tick.value} data-number="" x={0} y={MARGIN + tick.y}>
              {fault === "formatsItself" ? tick.value.toFixed(2) : format(tick.value)}
            </text>
          ))}
          {gaps.map((gap) => (
            <g key={gap.keys[0]} data-unknown="">
              <rect x={MARGIN + gap.rect.x + (fault === "misplacedGap" ? 7 : 0)} y={MARGIN + gap.rect.y} width={gap.rect.width} height={gap.rect.height} />
              {fault !== "noWord" && <text>{gap.label}</text>}
            </g>
          ))}
          {layout.slots.map((slot) => (
            <g key={slot.key}>
              {slot.kind !== "unknown" && <rect data-bar={slot.key} x={MARGIN + slot.bar.x} y={MARGIN + slot.bar.y} width={slot.bar.width} height={slot.bar.height} />}
              {slot.kind === "unknown" && fault === "barForUnknown" && <rect data-bar={slot.key} x={MARGIN + slot.gap.x} y={MARGIN} width={slot.gap.width} height={slot.gap.height} />}
              {slot.kind === "partial" && fault !== "noRemainder" && <rect data-partial={slot.key} x={MARGIN + slot.remainder.x} y={MARGIN + slot.remainder.y} width={slot.remainder.width} height={slot.remainder.height} />}
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}

async function violationsOf(fault?: Fault, model: ColumnsOverTimeModel = contractColumnsModel()): Promise<string[]> {
  const layout = layoutColumnsOverTime(model, { width: 600, height: 86 });
  return checkColumnsRenderer({
    model,
    layout,
    format: contractFormat,
    render: (input) => {
      const { container } = render(<ToyColumns {...input} {...(fault === undefined ? {} : { fault })} />);
      return {
        root: container,
        origin: { x: MARGIN, y: MARGIN },
        showTable: () => {
          fireEvent.click(container.querySelector("button")!);
        },
      };
    },
  });
}

const rulesOf = (violations: string[]) => [...new Set(violations.map((line) => line.slice(0, 2)))];

const FAULTS: [string, Fault, string][] = [
  ["skips the gap of an unknown run", "skipsGap", "D1"],
  ["draws a gap box in the wrong place", "misplacedGap", "D1"],
  ["draws a gap without the word unknown", "noWord", "D2"],
  ["draws no remainder marker for a partly known period", "noRemainder", "D3"],
  ["draws a bar for an unknown period", "barForUnknown", "D4"],
  ["names the chart without saying how many periods are unknown", "wrongName", "D5"],
  ["offers no table", "noTable", "D6"],
  ["shows a table that writes an unknown figure as 0.00", "wrongTable", "D6"],
  ["captions the table with another name", "wrongCaption", "D6"],
  ["formats a tick itself", "formatsItself", "D7"],
];

describe("the renderer contract on toy renderers", () => {
  it("passes a minimal correct renderer", async () => {
    expect(await violationsOf()).toEqual([]);
  });

  it.each(FAULTS)("fails the matching rule when a renderer %s", async (_what, fault, rule) => {
    const violations = await violationsOf(fault);
    expect(rulesOf(violations)).toEqual([rule]);
    expect(violations.length).toBeGreaterThan(0);
  });
});

// Stacked columns meet the same rules D1 to D7: a toy that paints the whole
// stack as one bar passes, and each fault fires on the stacked fixture too.
describe("the renderer contract on toy renderers of stacked columns", () => {
  it("passes a minimal correct renderer", async () => {
    expect(await violationsOf(undefined, contractStackedModel())).toEqual([]);
  });

  it.each(FAULTS)("fails the matching rule when a renderer %s", async (_what, fault, rule) => {
    const violations = await violationsOf(fault, contractStackedModel());
    expect(rulesOf(violations)).toEqual([rule]);
  });
});
