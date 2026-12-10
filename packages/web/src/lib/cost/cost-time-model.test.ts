// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { layoutLines, linesSummary, toTable } from "@agent-cost-analyzer/charts-core";
import { PRICE_MARKER, sampleCostSeries } from "../../test-support/cost-fixture.js";
import { SeriesPalette } from "./series-colors.js";
import { chartLines, groupPriceMarkers, type ChartPoint } from "./series-model.js";
import { costColumnsModel, costIndexedModel, costLinesModel, costRunningTotalModel, costSmallMultiplesModel, pointDatum } from "./cost-time-model.js";

// The cost-over-time charts (W15 to W19) as chart-core models, built from
// the series model's points: the missing-data rules are the core's.
const palette = new SeriesPalette(["portal", "billing", "tools"]);
const lines = chartLines(sampleCostSeries(), { palette, unit: "AI_CREDITS" });
const point = (value: number | null, turns: number, knownTurns: number): ChartPoint => ({ period: "2026-W40", start: "2026-09-28", end: "2026-10-04", value, turns, knownTurns, partial: knownTurns > 0 && knownTurns < turns });

describe("pointDatum", () => {
  it("reads an idle period as a known 0, a period with no known cost as unknown, a partly known one as partial", () => {
    expect(pointDatum(point(0, 0, 0))).toMatchObject({ kind: "known", value: 0, coverage: { known: 0, total: 0 } });
    expect(pointDatum(point(null, 12, 0))).toMatchObject({ kind: "unknown", reason: "no known cost for these turns", coverage: { known: 0, total: 12 } });
    expect(pointDatum(point(7, 12, 10))).toMatchObject({ kind: "partial", value: 7, coverage: { known: 10, total: 12 } });
    expect(pointDatum(point(7, 3, 3))).toMatchObject({ kind: "known", value: 7, coverage: { known: 3, total: 3 } });
  });
});

describe("costColumnsModel (W15)", () => {
  const tools = lines.find((line) => line.key === "tools")!;
  const markers = groupPriceMarkers([PRICE_MARKER]);
  const model = costColumnsModel({ title: "Cost over time, Internal tools", line: tools, bucket: "week", unit: "AI_CREDITS", unitLabel: "AI Credits", markers });

  it("has a column per bucket, labeled as the axis and the table write it", () => {
    expect(model.columns).toHaveLength(tools.points.length);
    expect(model.columns[0]!.period).toEqual({ key: tools.points[0]!.period, label: "Aug 3", longLabel: "Week of Aug 3, 2026" });
    expect(model.periodLabel).toBe("Week");
    expect(model.valueLabel).toBe("Internal tools (AI Credits)");
  });

  it("puts a price change at its day inside its bucket, described as the table writes it", () => {
    const index = tools.points.findIndex((item) => item.start <= PRICE_MARKER.date && PRICE_MARKER.date <= item.end);
    const marker = model.markers[0]!;
    // Oct 7 is the third day of the week of Oct 5: (2 + 0.5) / 7 of the way in.
    expect(marker.position).toBeCloseTo(index + 2.5 / 7, 9);
    expect(marker).toMatchObject({ key: "marker-2026-10-07-claude-sonnet-5.5", kind: "documented", label: "Price change Oct 7, 2026" });
    expect(marker.description).toMatch(/^claude-sonnet-5\.5 \(GitHub Copilot\): cached input \$0\.20 to \$0\.10 per million tokens/);
  });

  it("keeps a change outside the buckets in the table as a note, off the axis", () => {
    const outside = costColumnsModel({ title: "T", line: tools, bucket: "week", unit: "AI_CREDITS", unitLabel: "AI Credits", markers: groupPriceMarkers([{ ...PRICE_MARKER, date: "2027-03-01" }]) });
    expect(outside.markers).toEqual([]);
    expect(outside.notes.map((note) => note.header)).toEqual(["Price change Mar 1, 2027"]);
  });
});

describe("costRunningTotalModel (W16)", () => {
  it("adds up the known cost; an unknown bucket is a gap and every later total is a lower bound", () => {
    const tools = lines.find((line) => line.key === "tools")!;
    const model = costRunningTotalModel({ title: "Running total of known cost", line: tools, bucket: "week", unit: "AI_CREDITS" });
    const data = model.series[0]!.data;
    const gap = tools.points.findIndex((item) => item.value === null);
    expect(gap).toBeGreaterThan(0);
    expect(data[gap - 1]!.kind).toBe("known");
    expect(data[gap]!.kind).toBe("unknown");
    expect(data.slice(gap + 1).every((datum) => datum.kind === "partial")).toBe(true);
    const knownSum = tools.points.reduce((sum, item) => sum + (item.value ?? 0), 0);
    const last = data.at(-1)!;
    expect(last.kind === "unknown" ? null : last.value).toBeCloseTo(knownSum, 9);
    expect(model.series[0]!.label).toBe("Internal tools");
  });
});

describe("costLinesModel (W17)", () => {
  const model = costLinesModel({ title: "Cost over time by project", lines, bucket: "week", unit: "AI_CREDITS", unitLabel: "AI Credits", markers: groupPriceMarkers([PRICE_MARKER]) })!;

  it("is null when there is nothing to draw", () => {
    expect(costLinesModel({ title: "T", lines: [], bucket: "week", unit: "AI_CREDITS", unitLabel: "AI Credits" })).toBeNull();
  });

  it("has a series per line, headed in the table with the unit, and one coverage per bucket", () => {
    expect(model.series.map((series) => [series.key, series.label])).toEqual([
      ["portal", "Customer portal (AI Credits)"],
      ["billing", "Billing service (AI Credits)"],
      ["tools", "Internal tools (AI Credits)"],
    ]);
    expect(model.coverageBy).toBe("period");
    expect(model.markers.map((marker) => marker.key)).toEqual(["marker-2026-10-07-claude-sonnet-5.5"]);
  });

  it("leaves a bucket unknown only in the series that has no known cost there", () => {
    const gap = lines[2]!.points.findIndex((item) => item.value === null);
    expect(model.series.map((series) => series.data[gap]!.kind)).toEqual(["known", "known", "unknown"]);
  });
});

// W19 (plan §8.2): each line indexed to its first bucket with a known,
// non-zero cost (= 100), with a reference line at 100. The cases of the
// former indexedLines tests, on the model.
describe("costIndexedModel (W19)", () => {
  const valueOf = (model: NonNullable<ReturnType<typeof costIndexedModel>>, series: number, index: number) => {
    const datum = model.series[series]!.data[index]!;
    return datum.kind === "unknown" ? null : datum.value;
  };

  it("indexes each line to its first known, non-zero bucket and keeps gaps", () => {
    const model = costIndexedModel({ title: "Indexed cost, first period = 100", lines, bucket: "week" })!;
    expect(valueOf(model, 0, 0)).toBeCloseTo(100);
    expect(valueOf(model, 0, 12)).toBeCloseTo((61 / 38) * 100);
    expect(model.series[2]!.data[7]).toMatchObject({ kind: "unknown", reason: "no known cost for these turns" });
    expect(model.unit).toBe("index");
    expect(model.series[0]!.label).toBe("Customer portal (index)");
    expect(model.referenceLines).toEqual([{ key: "base", value: 100, label: "First period = 100" }]);
  });

  // Before its base a line has not started: not unknown, so no gap, no
  // "unknown" and no note; its table cells are empty. Unknown buckets after
  // the base stay gaps.
  it("starts a line at its base bucket, with nothing before it", () => {
    const shown = chartLines(sampleCostSeries([{ key: "x", label: "X", values: [0, null, 5, null, 10] }]), { palette, unit: "AI_CREDITS" });
    const model = costIndexedModel({ title: "Indexed", lines: shown, bucket: "week" })!;
    expect(model.series[0]!.start).toBe(2);
    expect(model.series[0]!.data.slice(2, 5).map((datum) => (datum.kind === "unknown" ? "unknown" : datum.value))).toEqual([100, "unknown", 200]);
    const layout = layoutLines(model, { width: 400, height: 100, x: "band", gapLanes: true });
    expect(layout.gaps.map((gap) => gap.keys.length)).toEqual([1]);
    expect(layout.gaps[0]!.from).toBe(3);
    const table = toTable(model, String);
    expect(table.rows.slice(0, 2).map((row) => row.cells[0]!.text)).toEqual(["", ""]);
    expect(table.rows.slice(0, 2).map((row) => row.cells.at(-1)!.text)).toEqual(["", ""]);
    expect(linesSummary(model).unknownCount).toBe(1);
  });

  it("is null when no line has a known cost to index", () => {
    const shown = chartLines(sampleCostSeries([{ key: "x", label: "X", values: [null, null] }]), { palette, unit: "AI_CREDITS" });
    expect(costIndexedModel({ title: "Indexed", lines: shown, bucket: "week" })).toBeNull();
  });
});

describe("costSmallMultiplesModel (W18)", () => {
  it("has a panel per line, named for its line, and one table for all", () => {
    const model = costSmallMultiplesModel({ title: "Cost over time, 3 projects", lines, bucket: "week", unit: "AI_CREDITS", unitLabel: "AI Credits", panelTitle: (line) => `${line.label}, weekly` })!;
    expect(model.kind).toBe("small-multiples");
    expect(model.series.map((series) => [series.key, series.label, series.title])).toEqual([
      ["portal", "Customer portal (AI Credits)", "Customer portal, weekly"],
      ["billing", "Billing service (AI Credits)", "Billing service, weekly"],
      ["tools", "Internal tools (AI Credits)", "Internal tools, weekly"],
    ]);
    expect(model.coverageBy).toBe("period");
  });
});
