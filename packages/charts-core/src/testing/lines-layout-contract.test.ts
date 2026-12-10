// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { layoutLines, type DrawnPoint, type LineGapMarker, type LinesFrame, type LinesLayout, type SeriesLayout } from "../lines/layout.js";
import { checkLinesLayout } from "./lines-layout-contract.js";
import { contractLinesModel } from "./fixtures.js";

const FRAME: LinesFrame = { width: 100, height: 20, yAxis: "none" };
const model = contractLinesModel();
const real = layoutLines(model, FRAME);
const only = real.series[0]!;
const withSeries = (layout: LinesLayout, series: SeriesLayout): LinesLayout => ({ ...layout, series: [series] });
const withPoints = (points: SeriesLayout["points"]): LinesLayout => withSeries(real, { ...only, points });
const pointAt = (index: number) => only.points[index]!;

describe("checkLinesLayout on real layouts", () => {
  it("passes the lines fixture in every axis mode and a narrow frame", () => {
    for (const frame of [FRAME, { ...FRAME, yAxis: "nice" as const }, { ...FRAME, yAxis: "data" as const, minTop: 1 }, { width: 3, height: 2 }]) {
      expect(checkLinesLayout(model, layoutLines(model, frame))).toEqual([]);
    }
    expect(only.points.map((point) => point.kind)).toEqual(["unknown", "known", "partial", "unknown", "unknown", "known", "unknown", "known", "known", "partial", "unknown"]);
    expect(only.runs.map((run) => run.points.length)).toEqual([2, 1, 3]);
  });
});

describe("checkLinesLayout fires on a broken layout", () => {
  it("L1: an unknown period drawn as a point", () => {
    const drawn = { ...pointAt(0), x: 0, y: 20 } as unknown as SeriesLayout["points"][number];
    expect(checkLinesLayout(model, withPoints([drawn, ...only.points.slice(1)]))).toEqual(["L1: unknown period p00 of ai-credits is drawn at a position"]);
  });

  it("L1: a drawn period that is an unknown point, and a point out of its place", () => {
    const first = pointAt(1);
    expect(checkLinesLayout(model, withPoints(only.points.map((point, index) => (index === 1 ? { kind: "unknown" as const, id: first.id, key: first.key, index: 1, reason: "x" } : point))))[0]).toBe("L1: known period p01 of ai-credits is an unknown point");
    expect(checkLinesLayout(model, withPoints(only.points.map((point, index) => (index === 1 ? { ...point, key: "elsewhere" } : point))))[0]).toBe("L1: point 1 of ai-credits is not period p01");
  });

  it("L2: a gap marker that is missing, shared, wrongly labeled or without area", () => {
    expect(checkLinesLayout(model, { ...real, gaps: real.gaps.slice(1) })).toEqual(["L2: unknown point ai-credits:p00 is in 0 gap markers"]);
    const gaps = real.gaps.map((gap, index): LineGapMarker => (index === 0 ? { ...gap, label: "n/a" as "unknown" } : gap));
    expect(checkLinesLayout(model, { ...real, gaps })).toEqual(['L2: a gap marker is labeled "n/a", not "unknown"']);
    const flat = real.gaps.map((gap, index): LineGapMarker => (index === 0 ? { ...gap, rect: { ...gap.rect, width: 0 } } : gap));
    expect(checkLinesLayout(model, { ...real, gaps: flat })).toEqual(["L2: the gap marker of ai-credits at 0 has no area"]);
    const shared = real.gaps.map((gap, index): LineGapMarker => (index === 0 ? { ...gap, keys: [...gap.keys, "p01"], to: 1 } : gap));
    expect(checkLinesLayout(model, { ...real, gaps: shared })[0]).toBe("L2: known point ai-credits:p01 is in a gap marker");
  });

  it("L3: a partial point outside the plot", () => {
    const partial = pointAt(2) as DrawnPoint;
    const broken = withPoints(only.points.map((point, index) => (index === 2 ? { ...partial, y: -3 } : point)));
    expect(checkLinesLayout(model, broken).filter((line) => line.startsWith("L3"))).toEqual(["L3: the partial point p02 of ai-credits is outside the plot"]);
  });

  it("L4: a NaN anywhere", () => {
    const broken = { ...real, ticks: [{ value: 0, y: Number.NaN }] };
    expect(checkLinesLayout(model, broken)).toEqual(["L4: layout.ticks[0].y is NaN"]);
  });

  it("L5: periods in another order than the points", () => {
    const swapped = [only.points[1]!, only.points[0]!, ...only.points.slice(2)];
    expect(checkLinesLayout(model, withPoints(swapped)).some((line) => line.startsWith("L5: table rows"))).toBe(true);
  });

  it("L5: a table cell whose state is not its point's", () => {
    const part = pointAt(2) as DrawnPoint;
    const broken = withPoints(only.points.map((point, index) => (index === 2 ? { ...part, kind: "known" as const } : point)));
    expect(checkLinesLayout(model, broken)).toContain("L5: the cell of p02 for ai-credits is partial, its point known");
  });

  it("L6: a run that joins two runs across an unknown point, a run that stops early and a wrong dot", () => {
    const [firstRun, dotRun, lastRun] = only.runs;
    const joined = withSeries(real, { ...only, runs: [{ ...firstRun!, to: dotRun!.to, points: [...firstRun!.points, ...dotRun!.points] }, lastRun!] });
    expect(checkLinesLayout(model, joined)).toEqual(["L6: ai-credits has runs [1-5, 7-9], expected [1-2, 5-5, 7-9]"]);
    const short = withSeries(real, { ...only, runs: [firstRun!, dotRun!, { ...lastRun!, to: 8, points: lastRun!.points.slice(0, 2) }] });
    expect(checkLinesLayout(model, short)).toEqual(["L6: ai-credits has runs [1-2, 5-5, 7-8], expected [1-2, 5-5, 7-9]"]);
    const dot = withSeries(real, { ...only, runs: [firstRun!, { ...dotRun!, dot: false }, lastRun!] });
    expect(checkLinesLayout(model, dot)).toEqual(["L6: the run 5-5 of ai-credits has one point and is not a dot"]);
  });

  it("L6: points of a run out of order", () => {
    const [firstRun, ...rest] = only.runs;
    const reversed = withSeries(real, { ...only, runs: [{ ...firstRun!, points: [...firstRun!.points].reverse() }, ...rest] });
    expect(checkLinesLayout(model, reversed)).toEqual(["L6: the run 1-2 of ai-credits is not in period order"]);
  });
});

describe("checkLinesLayout on reference lines", () => {
  const withLine = { ...model, referenceLines: [{ key: "base", label: "Base", value: 4 }] };
  const laid = layoutLines(withLine, FRAME);

  it("passes a reference line the axis spans, and L7 fires when the layout loses it or puts it outside the plot", () => {
    expect(checkLinesLayout(withLine, laid)).toEqual([]);
    expect(checkLinesLayout(withLine, { ...laid, referenceLines: [] })).toEqual(["L7: reference line base is not in the layout"]);
    expect(checkLinesLayout(withLine, { ...laid, referenceLines: laid.referenceLines.map((line) => ({ ...line, y: -1 })) })).toEqual(["L7: reference line base is outside the plot"]);
  });
});

