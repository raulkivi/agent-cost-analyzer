// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { priceChangeList } from "../../view-models/increment3-fixtures.js";
import { toPriceChangesViewModel } from "../../view-models/price-changes.js";
import { priceTimeline, timelineEntries } from "./timeline-model.js";

const vm = (overrides = {}) => toPriceChangesViewModel(priceChangeList(overrides));

describe("timelineEntries", () => {
  it("merges documented and observed changes oldest first, each keeping its kind", () => {
    const entries = timelineEntries(vm());
    expect(entries.map((entry) => `${entry.change.kind}:${entry.change.dateText}`)).toEqual(["documented:Oct 15", "observed:Oct 20"]);
  });

  it("puts a documented change before an observed one on the same day", () => {
    const base = priceChangeList();
    const observed = base.changes[1]!;
    const same = priceChangeList({ changes: [{ ...observed, date: "2026-10-15" }, base.changes[0]!] });
    expect(timelineEntries(toPriceChangesViewModel(same)).map((entry) => entry.change.kind)).toEqual(["documented", "observed"]);
  });

  it("gives every entry a key that differs between a documented and an observed change of one model and day", () => {
    const base = priceChangeList();
    const documented = base.changes[0]!;
    const observed = base.changes[1]!;
    const same = priceChangeList({ changes: [documented, { ...observed, date: documented.date, modelId: documented.modelId }] });
    const keys = timelineEntries(toPriceChangesViewModel(same)).map((entry) => entry.key);
    expect(new Set(keys).size).toBe(2);
  });
});

describe("priceTimeline", () => {
  it("takes the period asked for as the axis ends, with its date texts", () => {
    const model = vm({ since: "2026-10-01", until: "2026-10-31" });
    const timeline = priceTimeline(timelineEntries(model), model.range);
    expect([timeline.since, timeline.until, timeline.startLabel, timeline.endLabel]).toEqual(["2026-10-01", "2026-10-31", "Oct 1", "Oct 31"]);
  });

  it("spans the first to the last change when no period was given", () => {
    const timeline = priceTimeline(timelineEntries(vm()), undefined);
    expect([timeline.startLabel, timeline.endLabel]).toEqual(["Oct 15", "Oct 20"]);
  });

  it("describes each change with its date and kind, the words the chart's hover title used", () => {
    const timeline = priceTimeline(timelineEntries(vm()), undefined);
    expect(timeline.events.map((event) => event.description)).toEqual(["Oct 15 (documented)", "Oct 20 (inferred)"]);
    expect(timeline.events.map((event) => event.kind)).toEqual(["documented", "observed"]);
  });

  it("keeps every change when two share a day, model and channel", () => {
    const base = priceChangeList();
    const observed = base.changes[1]!;
    const twin = toPriceChangesViewModel(priceChangeList({ changes: [observed, { ...observed }] }));
    expect(priceTimeline(timelineEntries(twin), twin.range).events).toHaveLength(2);
  });
});
