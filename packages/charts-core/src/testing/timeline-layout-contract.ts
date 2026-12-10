// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { TimelineLayout } from "../timeline/layout.js";
import { dayNumber, type TimelineModel } from "../timeline/model.js";
import { toTable } from "../table/to-table.js";
import { numbersIn } from "./columns-layout-contract.js";

// The rules of the renderer contract (docs/plans/ledger-v2/charts-core.md §5)
// that apply to a timeline, over a model and its layout. Events carry no
// figure, so there is no missing data and L1 to L3 and L6 have nothing to
// check. L4 and L5 are as for the other models; L8 and L9 are the timeline's
// own: L8, every event is a mark inside the drawing, in date order and at the
// place its day gives; L9, the first mark is labeled and no two labeled marks
// are nearer than the layout's label gap. Pure: it returns the violations,
// one line each starting with the rule's number.

const TOLERANCE = 1e-9;

export function checkTimelineLayout(model: TimelineModel, layout: TimelineLayout): string[] {
  const violations: string[] = [];

  // L4: no NaN or infinity anywhere in the layout.
  const numbers: string[] = [];
  numbersIn(layout, "layout", numbers);
  violations.push(...numbers.map((line) => `L4: ${line}`));

  // L5: the table has the events' keys in the marks' order.
  const rows = toTable(model, String).rows;
  const keys = layout.marks.map((mark) => mark.key);
  if (rows.length !== keys.length || rows.some((row, index) => row.key !== keys[index])) {
    violations.push(`L5: table rows [${rows.map((row) => row.key).join(", ")}] differ from marks [${keys.join(", ")}]`);
  }

  // L8: a mark per event in date order, inside the drawing, at the place its day gives.
  if (layout.marks.length !== model.events.length || layout.marks.some((mark, index) => mark.key !== model.events[index]!.key)) {
    violations.push(`L8: marks [${keys.join(", ")}] are not the events [${model.events.map((event) => event.key).join(", ")}]`);
  } else {
    const from = layout.start.x;
    const to = layout.end.x;
    const span = model.since === null || model.until === null ? 0 : dayNumber(model.until) - dayNumber(model.since);
    layout.marks.forEach((mark, index) => {
      if (mark.x < -TOLERANCE || mark.x > layout.width + TOLERANCE) violations.push(`L8: the mark ${mark.key} is outside the drawing`);
      if (index > 0 && mark.x < layout.marks[index - 1]!.x - TOLERANCE) violations.push(`L8: the mark ${mark.key} is before the one at the event before it`);
      const want = span <= 0 ? layout.width / 2 : from + ((dayNumber(model.events[index]!.date) - dayNumber(model.since!)) / span) * (to - from);
      if (Math.abs(mark.x - want) > 1e-6) violations.push(`L8: the mark ${mark.key} is at ${mark.x}, its day gives ${want}`);
    });
  }

  // L9: the first mark is labeled, and labeled marks keep the label gap.
  if (layout.marks.length > 0 && !layout.marks[0]!.labeled) violations.push("L9: the first mark has no label");
  let previous: number | null = null;
  for (const mark of layout.marks) {
    if (!mark.labeled) continue;
    if (previous !== null && mark.x - previous < layout.minLabelGap - TOLERANCE) violations.push(`L9: the label of ${mark.key} is nearer than ${layout.minLabelGap} to the one before`);
    previous = mark.x;
  }
  return violations;
}
