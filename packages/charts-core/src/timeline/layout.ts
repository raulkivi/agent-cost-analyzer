// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { dayNumber, type TimelineModel } from "./model.js";

// The geometry of a timeline in abstract units: x from 0 to `width`, the
// axis between the padding. A renderer adds its rail, shapes and text and
// does no date or label-collision arithmetic itself
// (docs/plans/ledger-v2/charts-core.md §3.8).

export interface TimelineFrame {
  // The drawing's width, above 0 and at most 1e6.
  readonly width: number;
  // Room kept at each end for the first and last mark; default 8, from 0 to under half the width.
  readonly pad?: number;
  // A label is dropped when its mark is nearer than this to the last labeled one; default 40, from 0 to the width.
  readonly minLabelGap?: number;
}

export interface TimelineMark {
  readonly key: string;
  readonly index: number;
  readonly x: number;
  readonly kind: string;
  readonly label: string;
  readonly description: string;
  // False when the label would run into the one before; the mark stays.
  readonly labeled: boolean;
}

export interface TimelineLayout {
  readonly kind: "timeline";
  readonly width: number;
  // The label gap the layout applied, so a check can hold it to it.
  readonly minLabelGap: number;
  // Both in the middle when the axis is one day or has no length.
  readonly start: { readonly x: number; readonly text: string };
  readonly end: { readonly x: number; readonly text: string };
  // One per event, oldest first.
  readonly marks: readonly TimelineMark[];
}

const MAX_EXTENT = 1e6;
const DEFAULT_PAD = 8;
const DEFAULT_LABEL_GAP = 40;

// Every bound is checked before any arithmetic on the frame.
function checkFrame({ width, pad, minLabelGap }: TimelineFrame): void {
  if (!Number.isFinite(width) || !(width > 0) || width > MAX_EXTENT) throw new RangeError(`width must be above 0 and at most ${MAX_EXTENT}, got ${width}`);
  if (pad !== undefined && (!Number.isFinite(pad) || pad < 0 || pad >= width / 2)) throw new RangeError(`pad must be from 0 to under half the width ${width}, got ${pad}`);
  if (minLabelGap !== undefined && (!Number.isFinite(minLabelGap) || minLabelGap < 0 || minLabelGap > width)) throw new RangeError(`minLabelGap must be from 0 to the width ${width}, got ${minLabelGap}`);
}

export function layoutTimeline(model: TimelineModel, frame: TimelineFrame): TimelineLayout {
  checkFrame(frame);
  const { width } = frame;
  const pad = frame.pad ?? DEFAULT_PAD;
  const minLabelGap = frame.minLabelGap ?? DEFAULT_LABEL_GAP;
  const span = model.since === null || model.until === null ? 0 : dayNumber(model.until) - dayNumber(model.since);
  const place = (day: string) => (span <= 0 ? width / 2 : pad + ((dayNumber(day) - dayNumber(model.since!)) / span) * (width - 2 * pad));
  let previous = Number.NEGATIVE_INFINITY;
  const marks = model.events.map((event, index): TimelineMark => {
    const x = place(event.date);
    const labeled = x - previous >= minLabelGap;
    if (labeled) previous = x;
    return { key: event.key, index, x, kind: event.kind, label: event.label, description: event.description, labeled };
  });
  return {
    kind: "timeline",
    width,
    minLabelGap,
    start: { x: span <= 0 ? width / 2 : pad, text: model.startLabel },
    end: { x: span <= 0 ? width / 2 : width - pad, text: model.endLabel },
    marks,
  };
}
