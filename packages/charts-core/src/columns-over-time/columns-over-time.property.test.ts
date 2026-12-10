// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { known, maxOf, partial, sumOf, unknown, type Datum } from "../value/datum.js";
import { layoutColumnsOverTime, type ColumnsFrame } from "./layout.js";
import { columnsOverTime } from "./model.js";
import { columnsOverTimeTable } from "./table.js";

const value = fc.double({ min: 0, max: 1e12, noNaN: true, noDefaultInfinity: true });
const reason = fc.constantFrom("No AI Credits recorded", "not replayed");
const datum: fc.Arbitrary<Datum> = fc.oneof(
  value.map((amount) => known(amount)),
  fc.constant(known(0, { coverage: { known: 0, total: 0 } })),
  fc.tuple(value, fc.integer({ min: 2, max: 100 })).chain(([amount, total]) => fc.integer({ min: 1, max: total - 1 }).map((knownTurns) => partial(amount, { coverage: { known: knownTurns, total } }))),
  value.map((amount) => partial(amount)),
  reason.map((text) => unknown(text)),
  fc.tuple(reason, fc.integer({ min: 1, max: 100 })).map(([text, total]) => unknown(text, { coverage: { known: 0, total } })),
);
const data = fc.array(datum, { maxLength: 60 });
const frame: fc.Arbitrary<ColumnsFrame> = fc.record({
  width: fc.double({ min: 1, max: 4000, noNaN: true }),
  height: fc.double({ min: 20, max: 1000, noNaN: true }),
  minStep: fc.double({ min: 0, max: 40, noNaN: true }),
  capHeight: fc.double({ min: 0, max: 10, noNaN: true }),
  tickCount: fc.integer({ min: 0, max: 20 }),
  yAxis: fc.constantFrom("nice" as const, "data" as const),
  labels: fc.record({ width: fc.double({ min: 0, max: 80, noNaN: true }), maxLabels: fc.integer({ min: 1, max: 40 }), keepLast: fc.boolean() }),
});

const modelOf = (items: readonly Datum[]) =>
  columnsOverTime({
    title: "Chart",
    unit: "AI_CREDITS",
    periodLabel: "Day",
    valueLabel: "AI Credits",
    columns: items.map((item, index) => ({ period: { key: `p${index}`, label: `${index}` }, datum: item })),
  });

// Every number anywhere in the layout, however deep.
function numbersIn(node: unknown): number[] {
  if (typeof node === "number") return [node];
  if (Array.isArray(node)) return node.flatMap(numbersIn);
  if (node !== null && typeof node === "object") return Object.values(node).flatMap(numbersIn);
  return [];
}

describe("columns over time: invariants", () => {
  it("never lets an unknown figure count as 0 towards a maximum", () => {
    fc.assert(
      fc.property(data, fc.array(reason, { maxLength: 5 }), (items, reasons) => {
        const withUnknowns = [...items, ...reasons.map((text) => unknown(text))];
        expect(maxOf(withUnknowns)).toBe(maxOf(items));
        if (items.every((item) => item.kind === "unknown")) expect(maxOf(withUnknowns)).toBeNull();
      }),
    );
  });

  it("never emits NaN or an infinite coordinate", () => {
    fc.assert(
      fc.property(data, frame, (items, chartFrame) => {
        for (const number of numbersIn(layoutColumnsOverTime(modelOf(items), chartFrame))) {
          expect(Number.isFinite(number)).toBe(true);
        }
      }),
    );
  });

  it("gives the table one row per layout slot, same key, same order, same kind", () => {
    fc.assert(
      fc.property(data, frame, (items, chartFrame) => {
        const model = modelOf(items);
        const layout = layoutColumnsOverTime(model, chartFrame);
        const table = columnsOverTimeTable(model, String);
        expect(table.rows.map((row) => row.key)).toEqual(layout.slots.map((slot) => slot.key));
        table.rows.forEach((row, index) => expect(row.cells[0]!.state).toBe(layout.slots[index]!.kind));
      }),
    );
  });

  it("draws no bar for an unknown slot and puts each one in exactly one gap marker", () => {
    fc.assert(
      fc.property(data, frame, (items, chartFrame) => {
        const layout = layoutColumnsOverTime(modelOf(items), chartFrame);
        for (const slot of layout.slots) {
          const covering = layout.gaps.filter((gap) => gap.keys.includes(slot.key));
          if (slot.kind === "unknown") {
            expect("bar" in slot).toBe(false);
            expect(covering).toHaveLength(1);
          } else {
            expect(covering).toHaveLength(0);
          }
        }
      }),
    );
  });

  it("keeps every bar and remainder inside the plot", () => {
    fc.assert(
      fc.property(data, frame, (items, chartFrame) => {
        const layout = layoutColumnsOverTime(modelOf(items), chartFrame);
        const inside = (rect: { y: number; height: number }) => rect.y >= -1e-9 && rect.y + rect.height <= layout.height + 1e-9 && rect.height >= 0;
        for (const slot of layout.slots) {
          if (slot.kind !== "unknown") expect(inside(slot.bar)).toBe(true);
          if (slot.kind === "partial") expect(inside(slot.remainder)).toBe(true);
        }
      }),
    );
  });

  it("totals known parts exactly when every part is known", () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 1_000_000 }), { maxLength: 40 }), (counts) => {
        const total = sumOf(counts.map((count) => known(count)));
        expect(total).toEqual(known(counts.reduce((sum, count) => sum + count, 0)));
      }),
    );
  });
});
