// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkColumnsLayout } from "../testing/columns-layout-contract.js";
import { known, partial, unknown, type Datum } from "../value/datum.js";
import { layoutColumnsOverTime, type ColumnsFrame } from "./layout.js";
import { columnsOverTime } from "./model.js";

// Small on purpose: every property runs 100 samples and CI is three times
// slower than a developer PC.
const SERIES = ["a", "b", "c", "d"].map((key) => ({ key, label: key.toUpperCase() }));
const amount = fc.integer({ min: 0, max: 100_000 });
const part: fc.Arbitrary<Datum> = fc.oneof(
  amount.map((value) => known(value)),
  amount.map((value) => partial(value)),
  fc.constant(unknown("No outcome recorded")),
);
const columns = fc.array(fc.array(part, { minLength: SERIES.length, maxLength: SERIES.length }), { maxLength: 24 });
const frame: fc.Arbitrary<ColumnsFrame> = fc.record({
  width: fc.double({ min: 1, max: 2000, noNaN: true }),
  height: fc.double({ min: 20, max: 600, noNaN: true }),
  minStep: fc.double({ min: 0, max: 40, noNaN: true }),
  yAxis: fc.constantFrom("nice" as const, "data" as const),
});

const modelOf = (rows: Datum[][]) =>
  columnsOverTime({
    title: "Stacked",
    unit: "count",
    periodLabel: "Turn",
    valueLabel: "Tool calls",
    series: SERIES,
    columns: rows.map((row, index) => ({ period: { key: `p${index}`, label: `${index}` }, parts: row.map((datum, at) => ({ series: SERIES[at]!.key, datum })) })),
  });

describe("stacked columns: invariants", () => {
  it("meets the layout contract L1 to L6 for any parts and any frame", () => {
    fc.assert(
      fc.property(columns, frame, (rows, chartFrame) => {
        const model = modelOf(rows);
        expect(checkColumnsLayout(model, layoutColumnsOverTime(model, chartFrame))).toEqual([]);
      }),
    );
  });

  it("never counts an unknown part as 0: a column with one is partial or unknown, never known", () => {
    fc.assert(
      fc.property(columns, (rows) => {
        const model = modelOf(rows);
        model.columns.forEach(({ datum }, index) => {
          const kinds = rows[index]!.map((item) => item.kind);
          if (kinds.includes("unknown")) expect(datum.kind).not.toBe("known");
          if (kinds.every((kind) => kind === "unknown") && kinds.length > 0) expect(datum.kind).toBe("unknown");
        });
      }),
    );
  });

  it("makes the segments add up to the known part of the column", () => {
    fc.assert(
      fc.property(columns, (rows) => {
        const model = modelOf(rows);
        const layout = layoutColumnsOverTime(model, { width: 400, height: 200 });
        for (const slot of layout.slots) {
          if (slot.kind === "unknown") continue;
          const sum = slot.segments!.reduce((total, segment) => total + segment.value, 0);
          expect(sum).toBe(slot.value);
        }
      }),
    );
  });
});
