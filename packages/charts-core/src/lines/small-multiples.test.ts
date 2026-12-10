// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { toTable } from "../table/to-table.js";
import { checkLinesLayout } from "../testing/lines-layout-contract.js";
import { known, partial, unknown } from "../value/datum.js";
import { layoutLines } from "./layout.js";
import { sharedTop, smallMultiplePanels, smallMultiples, type SmallMultiplesInput } from "./small-multiples.js";

// Small multiples (W18): one compact lines chart per series, a shared or an
// own scale, and one table for all of them.
const PERIODS = ["w1", "w2", "w3"].map((key) => ({ key, label: key }));
const LOST = unknown("no known cost for these turns", { coverage: { known: 0, total: 2 } });
const series = (index: number, data = [known(index + 1, { coverage: { known: 1, total: 1 } }), LOST, partial(2, { coverage: { known: 1, total: 2 } })]) => ({ key: `s${index}`, label: `S${index} (AI Credits)`, title: `S${index}, weekly`, data });
const INPUT: SmallMultiplesInput = {
  title: "Cost over time, 10 projects",
  unit: "AI_CREDITS",
  periodLabel: "Week",
  periods: PERIODS,
  series: Array.from({ length: 10 }, (_, index) => series(index)),
  markers: [{ key: "m", position: 1, label: "Price change", description: "cheaper", kind: "documented" }],
  coverageBy: "period",
};

describe("small multiples", () => {
  const model = smallMultiples(INPUT);

  it("takes more series than one lines chart draws, and gives a one-series panel each, titled", () => {
    expect(model.kind).toBe("small-multiples");
    const panels = smallMultiplePanels(model);
    expect(panels).toHaveLength(10);
    expect(panels[3]!.title).toBe("S3, weekly");
    expect(panels[3]!.series.map((item) => item.key)).toEqual(["s3"]);
    expect(panels[3]!.markers.map((marker) => marker.key)).toEqual(["m"]);
    for (const panel of panels) expect(checkLinesLayout(panel, layoutLines(panel, { width: 200, height: 80, x: "band" }))).toEqual([]);
  });

  it("gives the shared scale's top: the largest drawn figure of every series, never an unknown", () => {
    expect(sharedTop(model)).toBe(10);
    expect(sharedTop(smallMultiples({ ...INPUT, series: [series(0, [LOST, LOST, LOST])] }))).toBeNull();
  });

  it("has one table for all, a column per series, coverage summed per period", () => {
    const table = toTable(model, String);
    expect(table.caption).toBe("Cost over time, 10 projects");
    expect(table.columns).toHaveLength(12);
    expect(table.columns.slice(-2)).toEqual(["Coverage", "Note"]);
    expect(table.rows[1]!.cells[10]!.text).toBe("0 of 20 turns known");
    expect(table.annotations.map((note) => note.key)).toEqual(["m"]);
  });

  it("rejects more than 100 series and the checks of a lines chart", () => {
    expect(() => smallMultiples({ ...INPUT, series: Array.from({ length: 101 }, (_, index) => series(index)) })).toThrow(RangeError);
    expect(() => smallMultiples({ ...INPUT, series: [] })).toThrow(RangeError);
    expect(() => smallMultiples({ ...INPUT, series: [{ ...series(0), title: " " }] })).toThrow(RangeError);
    expect(() => smallMultiples({ ...INPUT, series: [series(0), series(0)] })).toThrow(RangeError);
  });
});
