// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkBarsLayout } from "../testing/columns-layout-contract.js";
import { known, partial, unknown, type Datum } from "../value/datum.js";
import { layoutBars, type BarsFrame } from "./layout.js";
import { bars } from "./model.js";
import { barsTable } from "./table.js";

// Small on purpose: every property runs 100 samples and CI is three times
// slower than a developer PC.
const SERIES = ["a", "b", "c"].map((key) => ({ key, label: key.toUpperCase() }));
const amount = fc.integer({ min: 0, max: 100_000 });
const part: fc.Arbitrary<Datum> = fc.oneof(
  amount.map((value) => known(value)),
  amount.map((value) => partial(value)),
  fc.constant(unknown("No outcome recorded")),
);
const rows = fc.array(fc.array(part, { minLength: SERIES.length, maxLength: SERIES.length }), { maxLength: 30 });
const frame: fc.Arbitrary<BarsFrame> = fc.record({
  width: fc.double({ min: 10, max: 2000, noNaN: true }),
  rowHeight: fc.double({ min: 1, max: 100, noNaN: true }),
  axis: fc.constantFrom("data" as const, "nice" as const, "none" as const),
  minTop: fc.double({ min: 0, max: 5, noNaN: true }),
  minBarWidth: fc.double({ min: 0, max: 5, noNaN: true }),
});

const modelOf = (items: Datum[][]) =>
  bars({
    title: "Bars",
    unit: "count",
    categoryLabel: "Category",
    series: SERIES,
    rows: items.map((row, index) => ({ key: `r${index}`, label: `row ${index}`, parts: row.map((datum, at) => ({ series: SERIES[at]!.key, datum })) })),
  });

describe("bars: invariants", () => {
  it("meets the layout contract L1 to L6 for any parts and any frame", () => {
    fc.assert(
      fc.property(rows, frame, (items, chartFrame) => {
        const model = modelOf(items);
        expect(checkBarsLayout(model, layoutBars(model, chartFrame))).toEqual([]);
      }),
    );
  });

  it("never lets a row with an unknown part be known, nor draw an unknown row as a bar", () => {
    fc.assert(
      fc.property(rows, frame, (items, chartFrame) => {
        const model = modelOf(items);
        const layout = layoutBars(model, chartFrame);
        model.rows.forEach(({ datum }, index) => {
          const kinds = items[index]!.map((item) => item.kind);
          if (kinds.includes("unknown")) expect(datum.kind).not.toBe("known");
          if (datum.kind === "unknown") expect("bar" in layout.slots[index]!).toBe(false);
        });
      }),
    );
  });

  it("gives the table one row per slot, same key, same order", () => {
    fc.assert(
      fc.property(rows, (items) => {
        const model = modelOf(items);
        expect(barsTable(model, String).rows.map((row) => row.key)).toEqual(layoutBars(model, { width: 100 }).slots.map((slot) => slot.key));
      }),
    );
  });

  it("makes the segments add up to the drawn row, within the plot", () => {
    fc.assert(
      fc.property(rows, (items) => {
        const layout = layoutBars(modelOf(items), { width: 100 });
        for (const slot of layout.slots) {
          if (slot.kind === "unknown") continue;
          expect(slot.segments.reduce((total, segment) => total + segment.value, 0)).toBe(slot.value);
          expect(slot.bar.x + slot.bar.width + (slot.kind === "partial" ? slot.remainder.width : 0)).toBeLessThanOrEqual(layout.width + 1e-9);
        }
      }),
    );
  });
});
