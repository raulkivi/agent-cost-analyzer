// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { layoutTimeline, type TimelineFrame, type TimelineLayout, type TimelineMark } from "../timeline/layout.js";
import { timeline } from "../timeline/model.js";
import { contractTimelineModel } from "./fixtures.js";
import { checkTimelineLayout } from "./timeline-layout-contract.js";

const FRAME: TimelineFrame = { width: 480 };
const model = contractTimelineModel();
const real = layoutTimeline(model, FRAME);
const withMark = (layout: TimelineLayout, index: number, change: Partial<TimelineMark>): TimelineLayout => ({ ...layout, marks: layout.marks.map((mark, at) => (at === index ? { ...mark, ...change } : mark)) });

describe("checkTimelineLayout on real layouts", () => {
  it("passes the fixture in several frames, and an empty, a lone and a one-day timeline", () => {
    for (const frame of [FRAME, { width: 20, pad: 2, minLabelGap: 5 }, { width: 1e6, pad: 0, minLabelGap: 0 }]) {
      expect(checkTimelineLayout(model, layoutTimeline(model, frame))).toEqual([]);
    }
    const ev = (key: string, date: string) => ({ key, date, kind: "documented", label: date, description: date });
    for (const events of [[], [ev("a", "2026-10-15")], [ev("a", "2026-10-15"), ev("b", "2026-10-15")]]) {
      const small = timeline({ title: "t", events });
      expect(checkTimelineLayout(small, layoutTimeline(small, FRAME))).toEqual([]);
    }
    expect(real.marks.map((mark) => mark.labeled)).toEqual([true, false, true, false, true]);
  });
});

describe("checkTimelineLayout fires on a broken layout", () => {
  it("L4: a NaN anywhere", () => {
    expect(checkTimelineLayout(model, withMark(real, 0, { x: Number.NaN }))[0]).toBe("L4: layout.marks[0].x is NaN");
  });

  it("L5: marks in another order than the table's rows", () => {
    const broken = { ...real, marks: [real.marks[1]!, real.marks[0]!, ...real.marks.slice(2)] };
    expect(checkTimelineLayout(model, broken).some((line) => line.startsWith("L5: table rows"))).toBe(true);
  });

  it("L8: a lost event, a mark outside the drawing, a mark out of date order and one at the wrong place", () => {
    expect(checkTimelineLayout(model, { ...real, marks: real.marks.slice(1) })[0]!.startsWith("L5: table rows")).toBe(true);
    expect(checkTimelineLayout(model, { ...real, marks: real.marks.slice(1) }).some((line) => line.startsWith("L8: marks ["))).toBe(true);
    expect(checkTimelineLayout(model, withMark(real, 4, { x: real.width + 1 })).some((line) => line === `L8: the mark ${real.marks[4]!.key} is outside the drawing`)).toBe(true);
    expect(checkTimelineLayout(model, withMark(real, 2, { x: 1 })).some((line) => line.includes("is before the one at the event before it"))).toBe(true);
    expect(checkTimelineLayout(model, withMark(real, 1, { x: real.marks[1]!.x + 2 })).some((line) => line.includes("its day gives"))).toBe(true);
  });

  it("L9: an unlabeled first mark, and two labels nearer than the gap", () => {
    expect(checkTimelineLayout(model, withMark(real, 0, { labeled: false }))).toEqual(["L9: the first mark has no label"]);
    const crowded = withMark(real, 1, { labeled: true });
    expect(checkTimelineLayout(model, crowded)).toEqual([`L9: the label of ${real.marks[1]!.key} is nearer than 40 to the one before`]);
  });
});

describe("contractTimelineModel", () => {
  it("has two kinds, events a day apart and two on one day", () => {
    expect(model.events.map((event) => `${event.date}:${event.kind}`)).toEqual(["2026-10-15:documented", "2026-10-16:observed", "2026-11-20:documented", "2026-11-20:observed", "2026-12-24:documented"]);
  });
});
