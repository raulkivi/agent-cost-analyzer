// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkTimelineLayout } from "../testing/timeline-layout-contract.js";
import { layoutTimeline, type TimelineFrame } from "./layout.js";
import { timeline } from "./model.js";
import { timelineTable } from "./table.js";

// Small on purpose: every property runs 100 samples and CI is three times
// slower than a developer PC.
const day = fc.integer({ min: Date.UTC(1970, 0, 1), max: Date.UTC(2100, 11, 31) }).map((time) => new Date(time).toISOString().slice(0, 10));
const events = fc.array(day, { maxLength: 40 }).map((days) => days.map((date, index) => ({ key: `e${index}`, date, kind: index % 2 === 0 ? "documented" : "observed", label: date, description: `${date} change` })));
const frame: fc.Arbitrary<TimelineFrame> = fc.record({
  width: fc.double({ min: 20, max: 2000, noNaN: true }),
  minLabelGap: fc.double({ min: 0, max: 20, noNaN: true }),
});

describe("timeline: invariants", () => {
  it("meets the layout contract for any events and frame", () => {
    fc.assert(
      fc.property(events, frame, (items, size) => {
        const model = timeline({ title: "Events", events: items });
        expect(checkTimelineLayout(model, layoutTimeline(model, size))).toEqual([]);
      }),
    );
  });

  it("keeps every event, oldest first, and has a table row for each", () => {
    fc.assert(
      fc.property(events, (items) => {
        const model = timeline({ title: "Events", events: items });
        expect(model.events).toHaveLength(items.length);
        expect(model.events.map((event) => event.date)).toEqual([...items.map((event) => event.date)].sort());
        expect(timelineTable(model).rows.map((row) => row.key)).toEqual(model.events.map((event) => event.key));
      }),
    );
  });
});
