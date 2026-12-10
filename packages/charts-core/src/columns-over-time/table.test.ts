// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { toTable } from "../table/to-table.js";
import { known, partial, unknown } from "../value/datum.js";
import { DAYS, daysModel } from "./fixtures.js";
import { columnsOverTime } from "./model.js";
import { columnsOverTimeTable } from "./table.js";

const format = (value: number) => value.toFixed(2);

describe("columnsOverTimeTable: the table data each kind of period produces", () => {
  const table = columnsOverTimeTable(daysModel(), format);

  it("captions the table with the chart's name and heads it with the axis and the measure", () => {
    expect(table.caption).toBe("AI Credits by day");
    expect(table.rowHeader).toBe("Day");
    expect(table.columns).toEqual(["AI Credits", "Coverage", "Note"]);
  });

  it("writes a known period with the chart's own rounding and its coverage", () => {
    expect(table.rows[0]).toEqual({
      key: "2026-10-09",
      header: "10-09",
      cells: [
        { text: "5.00", state: "known" },
        { text: "all 2 turns known", state: "note" },
        { text: "", state: "note" },
      ],
    });
  });

  it("writes a partly known period as its known part with n of m turns known", () => {
    expect(table.rows[1]!.cells).toEqual([
      { text: "2.50", state: "partial" },
      { text: "21 of 23 turns known", state: "note" },
      { text: "", state: "note" },
    ]);
  });

  it("writes an unknown period as the word unknown with its reason, never 0", () => {
    expect(table.rows[2]!.cells).toEqual([
      { text: "unknown", state: "unknown" },
      { text: "0 of 4 turns known", state: "note" },
      { text: "No AI Credits recorded for these turns", state: "note" },
    ]);
  });

  it("writes an idle period as 0 over no turns", () => {
    expect(table.rows[3]!.cells.map((cell) => cell.text)).toEqual(["0.00", "no turns", ""]);
  });

  it("has one row per period, in the chart's order, and no footer unless asked", () => {
    expect(table.rows.map((row) => row.key)).toEqual(DAYS.columns.map(({ period }) => period.key));
    expect(table.footer).toBeUndefined();
    expect(table.annotations).toEqual([]);
  });
});

describe("columnsOverTimeTable: columns, totals and annotations", () => {
  it("leaves out the coverage and note columns when no period has one", () => {
    const model = columnsOverTime({ ...DAYS, columns: [{ period: { key: "a", label: "a", longLabel: "Week of Sep 21, 2026" }, datum: known(1) }] });
    const table = columnsOverTimeTable(model, format);
    expect(table.columns).toEqual(["AI Credits"]);
    expect(table.rows[0]).toEqual({ key: "a", header: "Week of Sep 21, 2026", cells: [{ text: "1.00", state: "known" }] });
  });

  it("notes a partial figure with no coverage, an estimate and a simulated figure", () => {
    const model = columnsOverTime({
      ...DAYS,
      columns: [
        { period: { key: "a", label: "a" }, datum: partial(1) },
        { period: { key: "b", label: "b" }, datum: known(2, { estimated: true, simulated: true }) },
      ],
    });
    const table = columnsOverTimeTable(model, format);
    expect(table.columns).toEqual(["AI Credits", "Note"]);
    expect(table.rows.map((row) => row.cells[1]!.text)).toEqual(["partly known", "estimate; simulated"]);
  });

  it("adds a totals footer that is a lower bound when a period is not fully known", () => {
    const table = columnsOverTimeTable(columnsOverTime({ ...DAYS, totalsRow: true }), format);
    expect(table.footer).toEqual({
      key: "total",
      header: "Total",
      cells: [
        { text: "7.50", state: "partial" },
        { text: "23 of 29 turns known", state: "note" },
        { text: "", state: "note" },
      ],
    });
  });

  it("totals all-unknown periods as unknown, not 0", () => {
    const model = columnsOverTime({ ...DAYS, totalsRow: true, columns: [{ period: { key: "a", label: "a" }, datum: unknown("x") }] });
    expect(columnsOverTimeTable(model, format).footer!.cells[0]).toEqual({ text: "unknown", state: "unknown" });
  });

  it("lists reference lines, then markers in axis order, after the rows", () => {
    const model = columnsOverTime({
      ...DAYS,
      referenceLines: [{ key: "measured", value: 4.82, label: "Measured" }],
      markers: [
        { key: "late", position: 3, label: "Oct 12", description: "Price change on Oct 12", kind: "documented" },
        { key: "early", position: 0.5, label: "Oct 9", description: "Observed change from Oct 9", kind: "observed" },
      ],
    });
    expect(columnsOverTimeTable(model, format).annotations).toEqual([
      { key: "measured", header: "Measured", text: "4.82" },
      { key: "early", header: "Oct 9", text: "Observed change from Oct 9" },
      { key: "late", header: "Oct 12", text: "Price change on Oct 12" },
    ]);
  });

  it("is what toTable returns for the model", () => {
    expect(toTable(daysModel(), format)).toEqual(columnsOverTimeTable(daysModel(), format));
  });
});
