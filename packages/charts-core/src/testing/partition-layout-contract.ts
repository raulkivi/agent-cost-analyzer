// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { PartitionLayout } from "../partition/layout.js";
import type { PartitionModel } from "../partition/model.js";
import { toTable } from "../table/to-table.js";
import { UNKNOWN_TEXT } from "../value/words.js";
import { numbersIn } from "./columns-layout-contract.js";

// Rules L1 to L5 of the renderer contract (docs/plans/ledger-v2/charts-core.md
// §5) for the partition, with two of its own: L8, the unknown marker lies
// after the segments and inside the bar, and L9, the segments run from the
// left edge in order and their shares add up to 100.0. Pure: it returns the
// violations, one line each starting with the rule's number. A partition has
// no partly known part, so L3 has nothing to check.

const TOLERANCE = 1e-9;

export function checkPartitionLayout(model: PartitionModel, layout: PartitionLayout): string[] {
  const violations: string[] = [];

  // L1: an unknown row is an unknown slot with a marker of positive area and never a segment; no other row is.
  model.rows.forEach((row, index) => {
    const slot = layout.slots[index];
    if (slot === undefined || slot.key !== row.key) {
      violations.push(`L1: slot ${index} is not ${row.key}`);
    } else if (row.datum.kind === "unknown") {
      if (slot.kind !== "unknown") violations.push(`L1: unknown part ${row.key} is a ${slot.kind} slot`);
      else if ("rect" in slot) violations.push(`L1: unknown part ${row.key} has a segment`);
      else if (!(slot.gap.width > 0 && slot.gap.height > 0)) violations.push(`L1: the gap of ${row.key} has no area`);
    } else if (slot.kind === "unknown") {
      violations.push(`L1: ${row.datum.kind} part ${row.key} is an unknown slot`);
    }
  });

  // L2: every unknown slot is in exactly one gap marker, which says "unknown"; a partition has none otherwise.
  const unknownKeys = layout.slots.flatMap((slot) => (slot.kind === "unknown" ? [slot.key] : []));
  for (const key of unknownKeys) {
    const holders = layout.gaps.filter((gap) => gap.keys.includes(key));
    if (holders.length !== 1) violations.push(`L2: unknown slot ${key} is in ${holders.length} gap markers`);
  }
  if (layout.gaps.length > 1) violations.push(`L2: ${layout.gaps.length} gap markers, expected one for all the unknown parts`);
  for (const gap of layout.gaps) {
    if (gap.label !== UNKNOWN_TEXT) violations.push(`L2: a gap marker is labeled "${String(gap.label)}", not "${UNKNOWN_TEXT}"`);
    if (gap.keys.some((key) => !unknownKeys.includes(key))) violations.push("L2: a gap marker holds a part that is not unknown");
  }

  // L4: no NaN or infinity anywhere in the layout.
  const numbers: string[] = [];
  numbersIn(layout, "layout", numbers);
  violations.push(...numbers.map((line) => `L4: ${line}`));

  // L5: the table has the slots' keys in the slots' order, and each figure cell states its slot's kind.
  const rows = toTable(model, String).rows;
  if (rows.length !== layout.slots.length || rows.some((row, index) => row.key !== layout.slots[index]!.key)) {
    violations.push(`L5: table rows [${rows.map((row) => row.key).join(", ")}] differ from slots [${layout.slots.map((slot) => slot.key).join(", ")}]`);
  } else {
    rows.forEach((row, index) => {
      const state = row.cells[0]?.state;
      if (state !== layout.slots[index]!.kind) violations.push(`L5: the cell of ${row.key} is ${String(state)}, its slot ${layout.slots[index]!.kind}`);
    });
  }

  // L8: the marker is after every segment and inside the bar.
  const known = layout.slots.flatMap((slot) => (slot.kind === "known" ? [slot] : []));
  const knownEnd = known.reduce((end, slot) => Math.max(end, slot.rect.x + slot.rect.width), 0);
  for (const gap of layout.gaps) {
    if (gap.rect.x < knownEnd - TOLERANCE) violations.push("L8: the gap marker is not after the known segments");
    if (gap.rect.x < -TOLERANCE || gap.rect.x + gap.rect.width > layout.width + TOLERANCE) violations.push("L8: the gap marker leaves the bar");
  }

  // L9: the segments run from the left edge in slot order without overlap, and their shares add up to 100.0.
  let at = 0;
  for (const slot of known) {
    if (Math.abs(slot.rect.x - at) > TOLERANCE) violations.push(`L9: the segment ${slot.key} starts at ${slot.rect.x}, not ${at}`);
    at = slot.rect.x + slot.rect.width;
  }
  if (known.length > 0 && layout.domain[1] > 0) {
    const shares = Math.round(known.reduce((sum, slot) => sum + slot.share * 10, 0));
    if (shares !== 1000) violations.push(`L9: the shares add up to ${shares / 10}, not 100`);
  }
  return violations;
}
