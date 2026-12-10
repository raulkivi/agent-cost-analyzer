// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { layoutBars, layoutColumnsOverTime, layoutLines, toTable, type BarsLayout, type BarsModel, type ColumnsLayout, type ColumnsOverTimeModel, type LinesLayout, type LinesModel, type ValueFormatter } from "@agent-cost-analyzer/charts-core";
import { checkBarsRenderer, checkColumnsRenderer, checkLinesRenderer, contractBarsModel, contractColumnsModel, contractFormat, contractLinesModel, contractReferenceBarsModel, contractStackedModel } from "@agent-cost-analyzer/charts-core/testing";
import { describe, expect, it } from "vitest";

// The contract has teeth: a minimal correct renderer passes it, and each
// toy below breaks exactly one rule and must fail exactly that rule. A
// renderer that cannot fail is not a test (architecture-plan.md, "Open/closed").

type Fault = "noReference" | "dropsAnnotation" | "skipsGap" | "barForUnknown" | "noTable" | "wrongName" | "formatsItself" | "noRemainder" | "misplacedGap" | "noWord" | "wrongTable" | "wrongCaption";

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

// The bars meet the same rules: a toy that writes each row as an HTML line
// passes, and each fault fires on the bars fixture too (an unknown row's gap
// carries its box in data-box, in the layout's units, as the HTML bars do).
function ToyBars({ model, layout, format, fault }: { model: BarsModel; layout: BarsLayout; format: ValueFormatter; fault?: Fault }) {
  const [showTable, setShowTable] = useState(false);
  const table = toTable(model, format);
  const unknownCount = layout.slots.filter((slot) => slot.kind === "unknown").length;
  const name = fault === "wrongName" ? model.title : unknownCount > 0 ? `${model.title}, ${unknownCount} rows unknown` : model.title;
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
            {fault !== "dropsAnnotation" &&
              table.annotations.map((note) => (
                <tr key={note.key}>
                  <th scope="row">{note.header}</th>
                  <td>{note.text}</td>
                </tr>
              ))}
          </tbody>
        </table>
      ) : (
        <div data-chart="bars" aria-label={name}>
          {fault !== "noReference" && layout.referenceLines.map((line) => <span key={line.key} data-reference={line.key} />)}
          {layout.slots.map((slot) => (
            <div key={slot.key}>
              {slot.kind === "unknown" ? (
                <>
                  {fault !== "skipsGap" && (
                    <span data-unknown="" data-box={`${slot.gap.x + (fault === "misplacedGap" ? 7 : 0)} ${slot.gap.y} ${slot.gap.width} ${slot.gap.height}`}>
                      {fault !== "noWord" && "unknown"}
                    </span>
                  )}
                  {fault === "barForUnknown" && <span data-bar={slot.key} />}
                </>
              ) : (
                <>
                  <span data-bar={slot.key} />
                  {slot.kind === "partial" && fault !== "noRemainder" && <span data-partial={slot.key} />}
                  <span data-number="">{fault === "formatsItself" ? slot.value.toFixed(2) : format(slot.value)}</span>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

async function barViolationsOf(fault?: Fault, model: BarsModel = contractBarsModel()): Promise<string[]> {
  return checkBarsRenderer({
    model,
    layout: layoutBars(model, { width: 100, axis: "none" }),
    format: contractFormat,
    render: (input) => {
      const { container } = render(<ToyBars {...input} {...(fault === undefined ? {} : { fault })} />);
      return {
        root: container,
        origin: { x: 0, y: 0 },
        showTable: () => {
          fireEvent.click(container.querySelector("button")!);
        },
      };
    },
  });
}

describe("the renderer contract on toy renderers of bars", () => {
  it("passes a minimal correct renderer", async () => {
    expect(await barViolationsOf()).toEqual([]);
  });

  it.each(FAULTS)("fails the matching rule when a renderer %s", async (_what, fault, rule) => {
    // A bars chart has no axis ticks, so the tick the columns toy formats itself is a figure at the bar.
    const violations = await barViolationsOf(fault);
    expect(rulesOf(violations)).toEqual([rule]);
  });
});

// The lines meet the same rules: a toy that draws a gap band per run of
// unknown points and a ring per partial one passes, and each fault fires on
// the lines fixture too. The frame has ticks, so a tick the toy formats itself
// is caught by D7.
function ToyLines({ model, layout, format, fault }: { model: LinesModel; layout: LinesLayout; format: ValueFormatter; fault?: Fault }) {
  const [showTable, setShowTable] = useState(false);
  const table = toTable(model, format);
  const points = layout.series.flatMap((series) => series.points);
  const unknownCount = points.filter((point) => point.kind === "unknown").length;
  const name = fault === "wrongName" ? model.title : unknownCount > 0 ? `${model.title}, ${unknownCount} points unknown` : model.title;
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
        <svg data-chart="lines" aria-label={name} width={layout.width + 2 * MARGIN} height={layout.height + 2 * MARGIN}>
          {layout.ticks.map((tick) => (
            <text key={tick.value} data-number="" x={0} y={MARGIN + tick.y}>
              {fault === "formatsItself" ? tick.value.toFixed(2) : format(tick.value)}
            </text>
          ))}
          {gaps.map((gap) => (
            <g key={`${gap.series}:${gap.from}`} data-unknown="">
              <rect x={MARGIN + gap.rect.x + (fault === "misplacedGap" ? 7 : 0)} y={MARGIN + gap.rect.y} width={gap.rect.width} height={gap.rect.height} />
              {fault !== "noWord" && <text>{gap.label}</text>}
            </g>
          ))}
          {points.map((point) =>
            point.kind === "unknown" ? (
              fault === "barForUnknown" ? <rect key={point.id} data-bar={point.id} /> : null
            ) : (
              <g key={point.id}>
                <circle cx={MARGIN + point.x} cy={MARGIN + point.y} r={2} />
                {point.kind === "partial" && fault !== "noRemainder" && <circle data-partial={point.id} cx={MARGIN + point.x} cy={MARGIN + point.y} r={4} />}
              </g>
            ),
          )}
        </svg>
      )}
    </div>
  );
}

async function lineViolationsOf(fault?: Fault): Promise<string[]> {
  const model = contractLinesModel();
  return checkLinesRenderer({
    model,
    layout: layoutLines(model, { width: 300, height: 60, yAxis: "nice" }),
    format: contractFormat,
    render: (input) => {
      const { container } = render(<ToyLines {...input} {...(fault === undefined ? {} : { fault })} />);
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

// Bars against a reference line: the line is an element of its own (D8) and a
// row of the table (D6), and the faults of the plain bars still fire.
describe("the renderer contract on toy renderers of bars with a reference line", () => {
  it("passes a minimal correct renderer", async () => {
    expect(await barViolationsOf(undefined, contractReferenceBarsModel())).toEqual([]);
  });

  it.each([...FAULTS, ["draws no element for the reference line", "noReference", "D8"] as [string, Fault, string], ["leaves the reference line out of the table", "dropsAnnotation", "D6"] as [string, Fault, string]])("fails the matching rule when a renderer %s", async (_what, fault, rule) => {
    const violations = await barViolationsOf(fault, contractReferenceBarsModel());
    expect(rulesOf(violations)).toEqual([rule]);
  });
});

describe("the renderer contract on toy renderers of lines", () => {
  it("passes a minimal correct renderer", async () => {
    expect(await lineViolationsOf()).toEqual([]);
  });

  it.each(FAULTS)("fails the matching rule when a renderer %s", async (_what, fault, rule) => {
    const violations = await lineViolationsOf(fault);
    expect(rulesOf(violations)).toEqual([rule]);
  });
});
