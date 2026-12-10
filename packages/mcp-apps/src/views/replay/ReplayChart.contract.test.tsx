// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render } from "@testing-library/react";
import { layoutLines, linesSummary } from "@agent-cost-analyzer/charts-core";
import { checkLinesLayout, checkLinesRenderer, contractFormat, contractLinesModel } from "@agent-cost-analyzer/charts-core/testing";
import { formatTick } from "@agent-cost-analyzer/ui-kit/lib/cost/cost-format";
import { describe, expect, it } from "vitest";
import type { ReplayTurnRow } from "../../view-models/index.js";
import { TwinChart } from "../charts/chart-twin.js";
import { LinesChart, linesLayoutFor } from "../charts/lines-chart.js";
import { describeReplayChart, replayModel } from "./chart-model.js";
import { ReplayChart, replaySpec } from "./ReplayChart.js";

// The renderer contract (charts-core.md §5) for U12's replay chart (C06):
// rules D1 to D8 and the table twin, with a gap marker per series, over the
// lines fixture and over a replay of turns not replayed and unknown figures.

const figure = (amount: number | null, label: "Measured" | "Simulated") => ({ text: amount === null ? "Unknown" : `${amount.toFixed(2)} AI Credits`, amount, known: amount !== null, label }) as const;
const turn = (turnIndex: number, measured: number | null, simulated: number | null, replayed = true): ReplayTurnRow => ({
  turnIndex,
  replayed,
  ...(replayed ? { outcomeText: "cache hit" } : { notReplayedReason: "no request trace for the turn" }),
  measured: figure(measured, "Measured"),
  simulated: figure(simulated, "Simulated"),
});
// Turns 1 and 2 not replayed, turn 3 not measured, turn 5 neither, and a lone known turn between.
const TURNS = [turn(0, 2, 1), turn(1, 3, null, false), turn(2, 3, null, false), turn(3, null, 2), turn(4, 4, 3), turn(5, null, null), turn(6, 1, 1)];

const showTable = (container: HTMLElement) => () => {
  fireEvent.click(Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "View as table")!);
};
const tick = (value: number) => formatTick(value, "AI_CREDITS");

describe("the replay chart under the renderer contract", () => {
  it("lays out as the core's lines (L1 to L5) in its own frame", () => {
    const model = replayModel(TURNS, "AI_CREDITS");
    expect(checkLinesLayout(model, linesLayoutFor(model, replaySpec(model, "AI_CREDITS")))).toEqual([]);
  });

  it("meets D1 to D8 and the table twin over the replay of turns not replayed and unknown figures", async () => {
    const model = replayModel(TURNS, "AI_CREDITS");
    const spec = replaySpec(model, "AI_CREDITS");
    const violations = await checkLinesRenderer({
      model,
      layout: linesLayoutFor(model, spec),
      format: tick,
      render: ({ model: drawn, format }) => {
        const { container } = render(
          <TwinChart model={drawn} format={format}>
            <ReplayChart lines={drawn} turns={TURNS} unit="AI_CREDITS" model="gpt-6.1-sol" />
          </TwinChart>,
        );
        return { root: container, origin: { x: spec.left, y: spec.top }, showTable: showTable(container) };
      },
    });
    expect(violations).toEqual([]);
  });

  it("meets D1 to D8 and the table twin over the lines fixture, which also has partial points, a dot and unknown ends", async () => {
    const model = contractLinesModel();
    const spec = { ...replaySpec(model, "AI_CREDITS") };
    const violations = await checkLinesRenderer({
      model,
      layout: layoutLines(model, { ...spec.frame, width: spec.width - spec.left - 4, height: spec.base - spec.top }),
      format: contractFormat,
      render: ({ model: drawn, format }) => {
        const { container } = render(
          <TwinChart model={drawn} format={format}>
            <LinesChart model={drawn} tickFormat={format} spec={spec} styleOf={() => ({ dashed: false, mark: "dot" })} name={`AI Credits per turn; ${linesSummary(drawn).unknownCount} points unknown`} pointTitle={() => "figure"} gapTitle={() => "unknown"} />
          </TwinChart>,
        );
        return { root: container, origin: { x: spec.left, y: spec.top }, showTable: showTable(container) };
      },
    });
    expect(violations).toEqual([]);
  });

  it("names the figures it leaves unknown, so D5 holds for the view's own name", () => {
    expect(describeReplayChart(TURNS, "AI_CREDITS", "m")).toMatch(/5 figures unknown/);
  });

  it("draws the measured line solid with dots and the simulated one dashed with diamonds, each labeled in the chart", () => {
    const { container } = render(<ReplayChart lines={replayModel(TURNS, "AI_CREDITS")} turns={TURNS} unit="AI_CREDITS" model="m" />);
    const measured = container.querySelector("[data-series='measured']")!;
    const simulated = container.querySelector("[data-series='simulated']")!;
    expect(measured.querySelector("polyline")!.getAttribute("stroke-dasharray")).toBeNull();
    expect(simulated.querySelector("polyline")!.getAttribute("stroke-dasharray")).not.toBeNull();
    expect(measured.querySelectorAll("circle")).toHaveLength(5);
    expect(simulated.querySelectorAll("path")).toHaveLength(4);
    expect(Array.from(container.querySelectorAll("[data-direct-label]")).map((node) => node.textContent)).toEqual(["Measured", "Simulated"]);
  });
});
