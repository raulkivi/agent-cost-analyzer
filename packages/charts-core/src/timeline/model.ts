// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// Timeline (docs/plans/ledger-v2/charts-core.md §3.8): dated events on one
// day scale, such as the price changes. The events carry no figure, so there
// is no missing data: every event is a mark, and the model checks its dates.

export interface TimelineEventInput {
  readonly key: string;
  // A calendar day, YYYY-MM-DD.
  readonly date: string;
  // What sort of event it is ("documented", "observed"); written in the table.
  readonly kind: string;
  // The date as the caller wants it written ("Oct 15"); the table's row header.
  readonly label: string;
  // The full text of the event: the mark's hover title and the table's cell.
  readonly description: string;
}

export interface TimelineInput {
  // Names the chart and captions its table.
  readonly title: string;
  // The axis ends. Default: the first and last event.
  readonly since?: string;
  readonly until?: string;
  // How the ends are written; default the date itself.
  readonly sinceLabel?: string;
  readonly untilLabel?: string;
  // Heads the table's first column; default "Date".
  readonly dateLabel?: string;
  readonly events: readonly TimelineEventInput[];
}

export interface TimelineModel {
  readonly kind: "timeline";
  readonly title: string;
  readonly dateLabel: string;
  // The axis ends as days, or null when there is no event and no period.
  readonly since: string | null;
  readonly until: string | null;
  readonly startLabel: string;
  readonly endLabel: string;
  // Oldest first; events of one day keep the caller's order.
  readonly events: readonly TimelineEventInput[];
}

// More events than any rail can show.
export const MAX_EVENTS = 10_000;
const DAY_MS = 86_400_000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function checkText(value: string, what: string): void {
  if (value.trim() === "") throw new RangeError(`${what} cannot be empty`);
}

// A real calendar day: "2026-02-30" and "2026-13-01" are refused.
function checkDay(value: string, what: string): void {
  const time = DAY.test(value) ? Date.parse(`${value}T00:00:00Z`) : Number.NaN;
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) throw new RangeError(`${what} must be a calendar day (YYYY-MM-DD), got ${value}`);
}

// Days since 1970, for the layout's scale.
export const dayNumber = (day: string): number => Date.parse(`${day}T00:00:00Z`) / DAY_MS;

export function timeline(input: TimelineInput): TimelineModel {
  checkText(input.title, "title");
  const dateLabel = input.dateLabel ?? "Date";
  checkText(dateLabel, "dateLabel");
  if (input.events.length > MAX_EVENTS) throw new RangeError(`at most ${MAX_EVENTS} events, got ${input.events.length}`);
  const keys = new Set<string>();
  for (const event of input.events) {
    checkText(event.key, "event key");
    if (keys.has(event.key)) throw new RangeError(`event key ${event.key} repeats`);
    keys.add(event.key);
    checkDay(event.date, `date of ${event.key}`);
    checkText(event.kind, `kind of ${event.key}`);
    checkText(event.label, `label of ${event.key}`);
    checkText(event.description, `description of ${event.key}`);
  }
  if (input.since !== undefined) checkDay(input.since, "since");
  if (input.until !== undefined) checkDay(input.until, "until");
  if (input.since !== undefined && input.until !== undefined && input.since > input.until) throw new RangeError(`since ${input.since} is after until ${input.until}`);
  // Stable: an equal date keeps the caller's order.
  const events = [...input.events].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const first = events[0];
  const last = events[events.length - 1];
  // An event outside the period widens it, so no event is drawn off the axis.
  const startsAtEvent = first !== undefined && (input.since === undefined || first.date < input.since);
  const endsAtEvent = last !== undefined && (input.until === undefined || last.date > input.until);
  const since = startsAtEvent ? first.date : (input.since ?? null);
  const until = endsAtEvent ? last.date : (input.until ?? null);
  return {
    kind: "timeline",
    title: input.title,
    dateLabel,
    since,
    until,
    startLabel: startsAtEvent ? first.label : (input.sinceLabel ?? since ?? ""),
    endLabel: endsAtEvent ? last.label : (input.untilLabel ?? until ?? ""),
    events,
  };
}

export interface TimelineSummary {
  readonly count: number;
  readonly byKind: Readonly<Record<string, number>>;
}

export function timelineSummary(model: TimelineModel): TimelineSummary {
  const byKind: Record<string, number> = {};
  for (const { kind } of model.events) byKind[kind] = (byKind[kind] ?? 0) + 1;
  return { count: model.events.length, byKind };
}
