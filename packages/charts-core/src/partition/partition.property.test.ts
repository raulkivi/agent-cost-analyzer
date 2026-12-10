// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkPartitionLayout } from "../testing/partition-layout-contract.js";
import { known, unknown, type Datum } from "../value/datum.js";
import { layoutPartition, type PartitionFrame } from "./layout.js";
import { partition } from "./model.js";
import { partitionTable } from "./table.js";

// Small on purpose: every property runs 100 samples and CI is three times
// slower than a developer PC.
const amount = fc.integer({ min: 0, max: 1_000_000 });
const part: fc.Arbitrary<Datum> = fc.oneof(
  amount.map((value) => known(value)),
  fc.constant(unknown("Not named in the log")),
);
const total: fc.Arbitrary<Datum> = fc.oneof(
  amount.map((value) => known(value)),
  fc.constant(unknown("Not recorded")),
);
const frame: fc.Arbitrary<PartitionFrame> = fc.record({
  width: fc.double({ min: 10, max: 2000, noNaN: true }),
  height: fc.double({ min: 1, max: 100, noNaN: true }),
});

const modelOf = (whole: Datum, items: Datum[]) =>
  partition({ title: "Whole", unit: "count", partLabel: "Part", valueLabel: "Count", total: whole, parts: items.map((datum, index) => ({ key: `p${index}`, label: `part ${index}`, datum })) });

describe("partition: invariants", () => {
  it("meets the layout contract for any parts, total and frame", () => {
    fc.assert(
      fc.property(total, fc.array(part, { maxLength: 30 }), frame, (whole, items, size) => {
        const model = modelOf(whole, items);
        expect(checkPartitionLayout(model, layoutPartition(model, size))).toEqual([]);
      }),
    );
  });

  it("has a table row per slot, with its key", () => {
    fc.assert(
      fc.property(total, fc.array(part, { maxLength: 30 }), (whole, items) => {
        const model = modelOf(whole, items);
        expect(partitionTable(model, String).rows.map((row) => row.key)).toEqual(layoutPartition(model, { width: 100 }).slots.map((slot) => slot.key));
      }),
    );
  });

  it("never draws an unknown part as a segment and never counts it as 0", () => {
    fc.assert(
      fc.property(total, fc.array(part, { maxLength: 30 }), (whole, items) => {
        const model = modelOf(whole, items);
        const layout = layoutPartition(model, { width: 100 });
        for (const slot of layout.slots) if (slot.kind === "unknown") expect("rect" in slot).toBe(false);
        expect(layout.gaps.length).toBe(items.some((datum) => datum.kind === "unknown") ? 1 : 0);
      }),
    );
  });
});
