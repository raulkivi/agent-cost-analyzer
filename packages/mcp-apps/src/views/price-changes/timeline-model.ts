// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { timeline, type TimelineModel } from "@agent-cost-analyzer/charts-core";
import type { DocumentedChangeView, ObservedChangeView, PriceChangesViewModel, RangeView } from "../../view-models/index.js";

// U13's timeline (board Increment3States.dc.html): the documented and the
// observed changes on one oldest-first rail, each still told apart by its
// kind. The chart core's timeline places them (C07); this file only says
// what the events are.

export type TimelineChange = DocumentedChangeView | ObservedChangeView;

export interface TimelineEntry {
  key: string;
  change: TimelineChange;
}

export function timelineEntries(vm: PriceChangesViewModel): TimelineEntry[] {
  const all: TimelineChange[] = [...vm.documented, ...vm.observed];
  return all
    .map((change) => ({ key: `${change.kind}:${change.date}:${change.channel}:${change.modelId}`, change }))
    .sort((a, b) => a.change.date.localeCompare(b.change.date) || (a.change.kind === b.change.kind ? 0 : a.change.kind === "documented" ? -1 : 1));
}

const kindWord = (change: TimelineChange) => (change.kind === "observed" ? "inferred" : "documented");

// The core's timeline of the entries: the period asked for as the axis ends
// (the first and last change when none was), each change's own date text.
// The index keeps a key unique when two changes share a day, model and channel.
export function priceTimeline(entries: readonly TimelineEntry[], range: RangeView | undefined): TimelineModel {
  return timeline({
    title: "Price changes",
    ...(range === undefined ? {} : { since: range.since, until: range.until, sinceLabel: range.sinceText, untilLabel: range.untilText }),
    events: entries.map(({ key, change }, index) => ({ key: `${key}#${index}`, date: change.date, kind: change.kind, label: change.dateText, description: `${change.dateText} (${kindWord(change)})` })),
  });
}
