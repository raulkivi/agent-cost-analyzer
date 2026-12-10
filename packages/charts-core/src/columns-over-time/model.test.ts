// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { known, partial, unknown } from "../value/datum.js";
import { DAYS } from "./fixtures.js";
import { columnsOverTime, columnsOverTimeSummary } from "./model.js";

describe("columnsOverTime", () => {
  it("keeps the periods in the given order and tags the model", () => {
    const model = columnsOverTime(DAYS);
    expect(model.kind).toBe("columns-over-time");
    expect(model.columns.map(({ period }) => period.key)).toEqual(["2026-10-09", "2026-10-10", "2026-10-11", "2026-10-12"]);
    expect(model.coverageNoun).toBe("turn");
    expect(model.referenceLines).toEqual([]);
    expect(model.markers).toEqual([]);
    expect(model.totalsRow).toBe(false);
  });

  it("accepts no columns: the renderer shows its empty text", () => {
    expect(columnsOverTime({ ...DAYS, columns: [] }).columns).toEqual([]);
  });

  it("refuses a repeated period key", () => {
    expect(() => columnsOverTime({ ...DAYS, columns: [DAYS.columns[0]!, DAYS.columns[0]!] })).toThrow(RangeError);
  });

  it("refuses a negative figure: columns grow from a zero baseline", () => {
    expect(() => columnsOverTime({ ...DAYS, columns: [{ period: { key: "a", label: "a" }, datum: known(-1) }] })).toThrow(RangeError);
  });

  it.each(["title", "periodLabel", "valueLabel"] as const)("refuses an empty %s", (field) => {
    expect(() => columnsOverTime({ ...DAYS, [field]: " " })).toThrow(RangeError);
  });

  it("refuses a marker outside the axis and a reference line that is not a finite figure", () => {
    const marker = { key: "m", position: 4.5, label: "Oct 7", description: "Price change", kind: "documented" };
    expect(() => columnsOverTime({ ...DAYS, markers: [marker] })).toThrow(RangeError);
    expect(() => columnsOverTime({ ...DAYS, markers: [{ ...marker, position: -0.1 }] })).toThrow(RangeError);
    expect(columnsOverTime({ ...DAYS, markers: [{ ...marker, position: 4 }] }).markers).toHaveLength(1);
    expect(() => columnsOverTime({ ...DAYS, referenceLines: [{ key: "r", value: Number.NaN, label: "Measured" }] })).toThrow(RangeError);
    expect(() => columnsOverTime({ ...DAYS, referenceLines: [{ key: "r", value: 1e20, label: "Measured" }] })).toThrow(RangeError);
  });

  it("refuses more columns than a chart can draw", () => {
    const columns = Array.from({ length: 10_001 }, (_, index) => ({ period: { key: `k${index}`, label: `${index}` }, datum: known(1) }));
    expect(() => columnsOverTime({ ...DAYS, columns })).toThrow(RangeError);
  });
});

describe("columnsOverTimeSummary (the inputs of an accessible name)", () => {
  it("counts each kind of period and finds the peak among known figures", () => {
    expect(columnsOverTimeSummary(columnsOverTime(DAYS))).toEqual({
      count: 4,
      peak: { key: "2026-10-09", label: "10-09", value: 5 },
      knownCount: 2,
      partialCount: 1,
      unknownCount: 1,
      idleCount: 1,
      estimatedCount: 0,
      simulatedCount: 0,
    });
  });

  it("has no peak when nothing is known, and takes the first of equal peaks", () => {
    const allUnknown = columnsOverTime({ ...DAYS, columns: [{ period: { key: "a", label: "a" }, datum: unknown("x") }] });
    expect(columnsOverTimeSummary(allUnknown).peak).toBeNull();
    const ties = columnsOverTime({
      ...DAYS,
      columns: [
        { period: { key: "a", label: "a" }, datum: partial(3) },
        { period: { key: "b", label: "b" }, datum: known(3, { estimated: true }) },
      ],
    });
    expect(columnsOverTimeSummary(ties).peak?.key).toBe("a");
    expect(columnsOverTimeSummary(ties).estimatedCount).toBe(1);
  });
});
