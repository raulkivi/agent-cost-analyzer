// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkLinesLayout } from "../testing/lines-layout-contract.js";
import { known, partial, unknown, type Datum } from "../value/datum.js";
import { layoutLines, type LinesFrame } from "./layout.js";
import { lines, runningTotal } from "./model.js";
import { linesTable } from "./table.js";

// Small on purpose: every property runs 100 samples and CI is three times
// slower than a developer PC.
const amount = fc.integer({ min: 0, max: 100_000 });
const point: fc.Arbitrary<Datum> = fc.oneof(
  amount.map((value) => known(value)),
  amount.map((value) => partial(value)),
  fc.constant(unknown("No credits recorded")),
);
const series = fc.array(point, { maxLength: 40 });
const frame: fc.Arbitrary<LinesFrame> = fc.record({
  width: fc.double({ min: 1, max: 2000, noNaN: true }),
  height: fc.double({ min: 1, max: 500, noNaN: true }),
  yAxis: fc.constantFrom("none" as const, "nice" as const, "data" as const),
  minTop: fc.double({ min: 0, max: 5, noNaN: true }),
  x: fc.constantFrom("edge" as const, "band" as const),
  gapLanes: fc.boolean(),
});

// Two series over the same periods: the second is the first's tail repeated.
const modelOf = (data: Datum[]) =>
  lines({
    title: "Lines",
    unit: "count",
    periodLabel: "Turn",
    periods: data.map((_, index) => ({ key: `p${index}`, label: `${index}` })),
    series: [
      { key: "a", label: "A", data },
      { key: "b", label: "B", data: data.map((_, index) => data[(index * 7 + 3) % data.length]!) },
    ],
  });

describe("lines: invariants", () => {
  // W19: a series that starts late has no point, gap or unknown before its start.
  it("meets the layout contract for any start of the second series", () => {
    fc.assert(
      fc.property(series, frame, fc.nat({ max: 40 }), (data, chartFrame, wanted) => {
        const base = modelOf(data);
        const model = lines({ ...base, series: [base.series[0]!, { ...base.series[1]!, start: Math.min(wanted, data.length) }] });
        const layout = layoutLines(model, chartFrame);
        expect(checkLinesLayout(model, layout)).toEqual([]);
        expect(layout.gaps.every((gap) => gap.series !== "b" || gap.from >= Math.min(wanted, data.length))).toBe(true);
      }),
    );
  });

  it("meets the layout contract L1 to L6 for any data and any frame", () => {
    fc.assert(
      fc.property(series, frame, (data, chartFrame) => {
        const model = modelOf(data);
        expect(checkLinesLayout(model, layoutLines(model, chartFrame))).toEqual([]);
      }),
    );
  });

  it("never draws an unknown point and never lets a line cross one", () => {
    fc.assert(
      fc.property(series, frame, (data, chartFrame) => {
        const model = modelOf(data);
        const layout = layoutLines(model, chartFrame);
        layout.series.forEach((drawn, at) => {
          const inRuns = new Set(drawn.runs.flatMap((run) => run.points.map((p) => p.index)));
          model.series[at]!.data.forEach((datum, index) => {
            expect(inRuns.has(index)).toBe(datum.kind !== "unknown");
          });
        });
      }),
    );
  });

  it("keeps every drawn point inside the plot", () => {
    fc.assert(
      fc.property(series, frame, (data, chartFrame) => {
        const layout = layoutLines(modelOf(data), chartFrame);
        for (const drawn of layout.series) {
          for (const p of drawn.points) {
            if (p.kind === "unknown") continue;
            expect(p.x).toBeGreaterThanOrEqual(-1e-9);
            expect(p.x).toBeLessThanOrEqual(layout.width + 1e-9);
            expect(p.y).toBeGreaterThanOrEqual(-1e-9);
            expect(p.y).toBeLessThanOrEqual(layout.height + 1e-9);
          }
        }
      }),
    );
  });

  it("has one table row per period, with a cell per series, for any data", () => {
    fc.assert(
      fc.property(series, (data) => {
        const model = modelOf(data);
        const table = linesTable(model, String);
        expect(table.rows.map((row) => row.key)).toEqual(model.periods.map((period) => period.key));
        for (const row of table.rows) expect(row.cells).toHaveLength(table.columns.length);
      }),
    );
  });

  it("keeps a running total that never guesses: unknown where the period is, a lower bound after any gap", () => {
    fc.assert(
      fc.property(series, (data) => {
        const totals = runningTotal(data);
        let broken = false;
        data.forEach((datum, index) => {
          const total = totals[index]!;
          if (datum.kind === "unknown") expect(total.kind).toBe("unknown");
          else if (broken || datum.kind === "partial") expect(total.kind).not.toBe("known");
          else expect(total.kind).toBe("known");
          if (datum.kind !== "known") broken = true;
        });
      }),
    );
  });
});
