// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkWaterfallLayout } from "../testing/waterfall-layout-contract.js";
import { known, partial, unknown, type Datum } from "../value/datum.js";
import { layoutWaterfall, type WaterfallFrame } from "./layout.js";
import { waterfall } from "./model.js";
import { waterfallTable } from "./table.js";

// Small on purpose: every property runs 100 samples and CI is three times
// slower than a developer PC.
const amount = fc.integer({ min: 0, max: 100_000 });
const total: fc.Arbitrary<Datum> = fc.oneof(
  amount.map((value) => known(value)),
  amount.map((value) => partial(value)),
  fc.constant(unknown("No priced turns")),
);
const effect: fc.Arbitrary<Datum> = fc.oneof(
  fc.integer({ min: -100_000, max: 100_000 }).map((value) => known(value)),
  fc.constant(unknown("No price")),
);
const walk = fc.tuple(total, fc.array(fc.record({ total: fc.boolean(), effect, sub: total }), { maxLength: 12 }), total);
const frame: fc.Arbitrary<WaterfallFrame> = fc.record({
  width: fc.double({ min: 10, max: 2000, noNaN: true }),
  height: fc.double({ min: 20, max: 1000, noNaN: true }),
  barFraction: fc.double({ min: 0.1, max: 1, noNaN: true }),
});

const modelOf = ([first, middle, last]: [Datum, { total: boolean; effect: Datum; sub: Datum }[], Datum]) =>
  waterfall({
    title: "Waterfall",
    unit: "USD",
    stepLabel: "Step",
    valueLabel: "USD",
    steps: [
      { key: "first", label: "First", kind: "total", datum: first },
      ...middle.map((item, index) => (item.total ? { key: `s${index}`, label: `s${index}`, kind: "total" as const, datum: item.sub } : { key: `s${index}`, label: `s${index}`, kind: "effect" as const, datum: item.effect })),
      { key: "last", label: "Last", kind: "total", datum: last },
    ],
  });

describe("waterfall: invariants", () => {
  it("meets the layout contract L1 to L5 and L8 for any walk and any frame", () => {
    fc.assert(
      fc.property(walk, frame, (steps, box) => {
        const model = modelOf(steps);
        expect(checkWaterfallLayout(model, layoutWaterfall(model, box))).toEqual([]);
      }),
    );
  });

  it("keeps every bar inside the plot and never places an effect after a break forward", () => {
    fc.assert(
      fc.property(walk, frame, (steps, box) => {
        const model = modelOf(steps);
        const layout = layoutWaterfall(model, box);
        for (const slot of layout.slots) {
          if (slot.kind === "unknown" || slot.bar === null) continue;
          expect(slot.bar.y).toBeGreaterThanOrEqual(-1e-9);
          expect(slot.bar.y + slot.bar.height).toBeLessThanOrEqual(layout.height + 1);
        }
        // An effect right after an unknown step has a level only if a known total follows.
        model.steps.forEach((step, index) => {
          const before = model.steps[index - 1];
          const slot = layout.slots[index]!;
          if (step.kind !== "effect" || before?.datum.kind !== "unknown" || slot.kind !== "known") return;
          const next = model.steps.slice(index + 1).find((item) => item.kind === "total" || item.datum.kind === "unknown")!;
          expect(slot.bar !== null).toBe(next.kind === "total" && next.datum.kind === "known");
        });
      }),
    );
  });

  it("gives one table row per step, in order", () => {
    fc.assert(
      fc.property(walk, (steps) => {
        const model = modelOf(steps);
        expect(waterfallTable(model, String).rows.map((row) => row.key)).toEqual(model.steps.map((step) => step.key));
      }),
    );
  });
});
