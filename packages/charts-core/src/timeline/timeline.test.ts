// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { layoutTimeline } from "./layout.js";
import { timeline, timelineSummary, type TimelineEventInput, type TimelineInput } from "./model.js";
import { timelineTable } from "./table.js";

const event = (key: string, date: string, kind = "documented"): TimelineEventInput => ({ key, date, kind, label: `label ${date}`, description: `${date} (${kind})` });
const INPUT: TimelineInput = {
  title: "Price changes",
  since: "2026-10-01",
  sinceLabel: "Oct 1",
  until: "2026-10-31",
  untilLabel: "Oct 31",
  events: [event("a", "2026-10-15"), event("b", "2026-10-20", "observed")],
};
const FRAME = { width: 480 };
const round = (value: number) => Math.round(value * 1e6) / 1e6;

describe("timeline: the model", () => {
  it("orders the events oldest first, equal dates in the caller's order", () => {
    const model = timeline({ ...INPUT, events: [event("late", "2026-10-20"), event("early", "2026-10-02"), event("same-1", "2026-10-20", "observed")] });
    expect(model.events.map((item) => item.key)).toEqual(["early", "late", "same-1"]);
  });

  it("takes the axis ends from the events when no period is given, with their labels", () => {
    const model = timeline({ title: "t", events: [event("b", "2026-10-20"), event("a", "2026-10-15")] });
    expect([model.since, model.until, model.startLabel, model.endLabel]).toEqual(["2026-10-15", "2026-10-20", "label 2026-10-15", "label 2026-10-20"]);
  });

  it("widens the period to take in an event outside it, and labels that end with the event", () => {
    const model = timeline({ ...INPUT, events: [event("early", "2026-09-20"), event("late", "2026-11-05")] });
    expect([model.since, model.until, model.startLabel, model.endLabel]).toEqual(["2026-09-20", "2026-11-05", "label 2026-09-20", "label 2026-11-05"]);
  });

  it("has no axis for no events and no period", () => {
    const model = timeline({ title: "t", events: [] });
    expect([model.since, model.until, model.startLabel, model.endLabel]).toEqual([null, null, "", ""]);
  });

  it("falls back to the date for a period's label", () => {
    const model = timeline({ title: "t", since: "2026-10-01", until: "2026-10-31", events: [] });
    expect([model.startLabel, model.endLabel]).toEqual(["2026-10-01", "2026-10-31"]);
  });

  it("refuses bad text, dates, periods and keys before building anything", () => {
    const bad: Partial<TimelineInput>[] = [
      { title: " " },
      { since: "2026-10-31", until: "2026-10-01" },
      { since: "2026-02-30" },
      { until: "10/31/2026" },
      { events: [event("a", "2026-13-01")] },
      { events: [event("a", "2026-10-01"), event("a", "2026-10-02")] },
      { events: [event(" ", "2026-10-01")] },
      { events: [{ ...event("a", "2026-10-01"), kind: "" }] },
      { events: [{ ...event("a", "2026-10-01"), label: " " }] },
      { events: [{ ...event("a", "2026-10-01"), description: "" }] },
      { events: [event("a", "1e20")] },
    ];
    for (const change of bad) expect(() => timeline({ ...INPUT, ...change }), JSON.stringify(change)).toThrow(RangeError);
  });

  it("counts the events for a name", () => {
    expect(timelineSummary(timeline(INPUT))).toEqual({ count: 2, byKind: { documented: 1, observed: 1 } });
  });
});

describe("timeline: the layout", () => {
  it("spreads the events over the period, a day scale, the ends at the padding", () => {
    const layout = layoutTimeline(timeline(INPUT), { ...FRAME, pad: 8 });
    expect([layout.start.x, layout.start.text, layout.end.x, layout.end.text]).toEqual([8, "Oct 1", 472, "Oct 31"]);
    expect(layout.marks.map((mark) => round(mark.x))).toEqual([round(8 + (14 / 30) * 464), round(8 + (19 / 30) * 464)]);
  });

  it("puts the first and last event at the ends when no period is given", () => {
    const layout = layoutTimeline(timeline({ title: "t", events: INPUT.events }), FRAME);
    expect(layout.marks.map((mark) => mark.x)).toEqual([layout.start.x, layout.end.x]);
  });

  it("centers a lone event and an axis of one day, both ends in the middle", () => {
    const lone = layoutTimeline(timeline({ title: "t", events: [event("a", "2026-10-15")] }), FRAME);
    expect([lone.marks[0]!.x, lone.start.x, lone.end.x]).toEqual([240, 240, 240]);
    const day = layoutTimeline(timeline({ ...INPUT, since: "2026-10-15", until: "2026-10-15", events: [event("a", "2026-10-15"), event("b", "2026-10-15", "observed")] }), FRAME);
    expect(day.marks.map((mark) => mark.x)).toEqual([240, 240]);
  });

  it("labels an event unless it is within the label gap of the labeled one before", () => {
    const near = timeline({ ...INPUT, until: "2026-12-31", events: [event("a", "2026-10-15"), event("b", "2026-10-16", "observed"), event("c", "2026-12-01")] });
    expect(layoutTimeline(near, FRAME).marks.map((mark) => mark.labeled)).toEqual([true, false, true]);
    expect(layoutTimeline(near, { ...FRAME, minLabelGap: 0 }).marks.map((mark) => mark.labeled)).toEqual([true, true, true]);
  });

  it("carries each event's key, kind, label and description", () => {
    const [first] = layoutTimeline(timeline(INPUT), FRAME).marks;
    expect(first).toMatchObject({ key: "a", index: 0, kind: "documented", label: "label 2026-10-15", description: "2026-10-15 (documented)" });
  });

  it("has no marks and empty ends for an empty timeline", () => {
    const layout = layoutTimeline(timeline({ title: "t", events: [] }), FRAME);
    expect([layout.marks, layout.start.text, layout.end.text]).toEqual([[], "", ""]);
  });

  it("refuses a frame out of range before drawing anything", () => {
    const model = timeline(INPUT);
    for (const bad of [{ width: 0 }, { width: Number.NaN }, { width: 2e6 }, { width: 480, pad: -1 }, { width: 480, pad: 240 }, { width: 480, pad: 1e20 }, { width: 480, minLabelGap: -1 }, { width: 480, minLabelGap: 481 }]) {
      expect(() => layoutTimeline(model, bad), JSON.stringify(bad)).toThrow(RangeError);
    }
  });

  it("spans the widest period a day scale holds", () => {
    const wide = layoutTimeline(timeline({ title: "t", events: [event("a", "0001-01-01"), event("b", "9999-12-31")] }), FRAME);
    expect(wide.marks.map((mark) => mark.x)).toEqual([8, 472]);
  });
});

describe("timeline: the table twin", () => {
  it("has a row per event, in order, with its kind and description", () => {
    const table = timelineTable(timeline(INPUT));
    expect(table.caption).toBe("Price changes");
    expect(table.rowHeader).toBe("Date");
    expect(table.columns).toEqual(["Kind", "Description"]);
    expect(table.rows.map((row) => [row.key, row.header, ...row.cells.map((cell) => cell.text)])).toEqual([
      ["a", "label 2026-10-15", "documented", "2026-10-15 (documented)"],
      ["b", "label 2026-10-20", "observed", "2026-10-20 (observed)"],
    ]);
    expect(table.annotations).toEqual([]);
  });
});
