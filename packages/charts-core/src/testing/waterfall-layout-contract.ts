// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { sameLevel, type WaterfallLayout } from "../waterfall/layout.js";
import type { WaterfallModel } from "../waterfall/model.js";
import { checkPlotLayout } from "./columns-layout-contract.js";

const TOLERANCE = 1e-9;

// Rules L1 to L5 of the renderer contract over a waterfall (a remainder sits
// on top of a partly known total), plus its own rule:
// L8: every drawn effect spans the levels it moves between, and every
// connector runs at the level its step ends on, into a total or into an
// effect that starts there.
export function checkWaterfallLayout(model: WaterfallModel, layout: WaterfallLayout): string[] {
  const violations = checkPlotLayout(model, layout);
  for (const slot of layout.slots) {
    if (slot.kind === "unknown" || slot.bar === null) continue;
    if (slot.from === null || slot.to === null) {
      violations.push(`L8: step ${slot.key} has a bar but no level`);
    } else if (slot.step === "effect" && Math.abs(slot.to - slot.from - slot.value) > TOLERANCE * Math.max(1, Math.abs(slot.value))) {
      violations.push(`L8: effect ${slot.key} moves from ${slot.from} to ${slot.to}, not by ${slot.value}`);
    }
  }
  for (const link of layout.connectors) {
    const here = layout.slots[link.from];
    const next = layout.slots[link.to];
    const end = here?.kind === "known" ? here.to : null;
    const start = next?.kind === "known" ? (next.step === "total" ? link.value : next.from) : null;
    if (end === null || start === null || !sameLevel(end, link.value) || !sameLevel(start, link.value)) {
      violations.push(`L8: the connector from step ${link.from} to ${link.to} is not at the level the first ends and the next starts on`);
    }
  }
  return violations;
}
