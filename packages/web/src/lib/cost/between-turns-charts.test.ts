// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { CostSeries, CostTotal } from "@agent-cost-analyzer/domain";
import { COST_FIXTURE_RANGE, costTotal, sampleCostSeries } from "../../test-support/cost-fixture.js";
import { turnsDatum } from "../bars-model.js";
import { costTotalFor, formatCostTotal } from "../insights/measures.js";
import { pointDatum } from "./cost-time-model.js";
import { SeriesPalette } from "./series-colors.js";
import { chartLines, costKpis } from "./series-model.js";

// Spend between turns (owner's decisions, 2026-12-16): a total that holds
// only an Agent Host session's spend between turns covers no turn but has a
// known amount, marked by betweenTurnsSessions. It is drawn at its amount,
// never as 0.

const betweenOnly: CostTotal = {
  turns: 0,
  knownTurns: 0,
  betweenTurnsSessions: 1,
  amounts: [{ currency: "AI_CREDITS", amount: 2, knownTurns: 0, betweenTurnsSessions: 1 }],
  usd: 0.02,
  estimated: false,
  apiEquivalentTurns: 0,
};
const turnsOnly: CostTotal = { ...costTotal(0.03, { turns: 2, knownTurns: 2 }) };

describe("bars over a total that holds only spend between turns", () => {
  it("draws the amount, not 0, and the vendor bars add up to the total", () => {
    const openai = turnsDatum(turnsOnly.usd, turnsOnly, "No known cost");
    const unknownVendor = turnsDatum(betweenOnly.usd, betweenOnly, "No known cost");
    expect(unknownVendor).toMatchObject({ kind: "known", value: 0.02 });
    expect(turnsDatum(2, betweenOnly, "No known cost")).toMatchObject({ kind: "known", value: 2 });
    const drawn = [openai, unknownVendor].reduce((sum, datum) => sum + (datum.kind === "unknown" ? 0 : datum.value), 0);
    expect(drawn).toBeCloseTo(0.05, 10);
  });

  it("keeps a real zero-turn total without the marker at today's known 0", () => {
    expect(turnsDatum(0, { turns: 0, knownTurns: 0 }, "No known cost")).toMatchObject({ kind: "known", value: 0 });
    expect(turnsDatum(null, { turns: 0, knownTurns: 0 }, "No known cost")).toMatchObject({ kind: "known", value: 0 });
  });

  it("is a lower bound when the total also has turns with no known cost", () => {
    expect(turnsDatum(2, { turns: 1, knownTurns: 0, betweenTurnsSessions: 1 }, "No known cost")).toMatchObject({ kind: "partial", value: 2, coverage: { known: 1, total: 2 } });
  });
});

describe("cost over time with a line that holds only spend between turns", () => {
  const palette = new SeriesPalette([]);
  const base = sampleCostSeries([{ key: "openai", label: "OpenAI", values: [3, 0] }], { groupBy: "vendor" });
  const [openai] = base.series;
  const unknownVendor = {
    ...openai!,
    key: null,
    label: "Unknown vendor",
    sessions: 1,
    turns: 0,
    total: betweenOnly,
    points: openai!.points.map((point, index) =>
      index === 0
        ? { ...point, sessions: 1, turns: 0, cost: betweenOnly, cumulative: betweenOnly }
        : { ...point, sessions: 0, turns: 0, cost: costTotal(null), cumulative: betweenOnly },
    ),
  };
  const series: CostSeries = { ...base, series: [openai!, unknownVendor] };
  const lines = chartLines(series, { palette, unit: "AI_CREDITS" });
  const between = lines[1]!;

  it("draws the line's point and total at the amount, not 0", () => {
    expect(between.points[0]).toMatchObject({ value: 2, turns: 0, knownTurns: 0, partial: false, betweenTurnsSessions: 1 });
    expect(pointDatum(between.points[0]!)).toMatchObject({ kind: "known", value: 2 });
    expect(between.total).toBe(2);
    expect(between.coverage).toMatchObject({ turns: 0, knownTurns: 0, betweenTurnsSessions: 1 });
  });

  it("draws a point with unknown turns and spend between turns as a lower bound", () => {
    const point = { ...between.points[0]!, turns: 3, knownTurns: 0 };
    expect(pointDatum(point)).toMatchObject({ kind: "partial", value: 2, coverage: { known: 1, total: 4 } });
  });

  it("keeps an idle point without the marker at a known 0", () => {
    expect(between.points[5]).toMatchObject({ value: 0, turns: 0 });
    expect(between.points[5]).not.toHaveProperty("betweenTurnsSessions");
    expect(pointDatum(between.points[5]!)).toMatchObject({ kind: "known", value: 0 });
  });

  it("adds the line to the KPI total, also when it is the only line", () => {
    expect(costKpis(lines, undefined, COST_FIXTURE_RANGE, { palette, unit: "AI_CREDITS" }).total).toBeCloseTo(lines[0]!.total! + 2, 10);
    expect(costKpis([between], undefined, COST_FIXTURE_RANGE, { palette, unit: "AI_CREDITS" })).toMatchObject({ total: 2, coverage: { turns: 0, knownTurns: 0, betweenTurnsSessions: 1 } });
  });

  it("keeps a series of idle lines at a 0 total", () => {
    const idle = { ...unknownVendor, total: costTotal(null), points: unknownVendor.points.map((point) => ({ ...point, cost: costTotal(null), cumulative: costTotal(null) })) };
    const idleLines = chartLines({ ...series, series: [idle] }, { palette, unit: "AI_CREDITS" });
    expect(idleLines[0]!.total).toBe(0);
    expect(costKpis(idleLines, undefined, COST_FIXTURE_RANGE, { palette, unit: "AI_CREDITS" }).total).toBe(0);
  });
});

describe("the Dashboard's cost tile", () => {
  it("shows a total of only spend between turns at its amount, not a dash", () => {
    expect(formatCostTotal(betweenOnly)).toBe("2.00 AI Credits");
    expect(formatCostTotal(costTotalFor([], "preferred"))).toBe("—");
  });
});
