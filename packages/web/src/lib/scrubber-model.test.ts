// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { CostFigure, Turn, TurnUsage } from "@agent-cost-analyzer/domain";
import { makeTurn } from "../test-support/turn-fixture.js";
import {
  scrubberCostText,
  scrubberSeries,
  scrubberStrip,
  scrubberStripWidth,
  scrubberValueText,
  turnAtOffset,
  turnForKey,
  type ScrubberSeries,
} from "./scrubber-model.js";

// The timeline scrubber's per-turn cost strip (Ledger v2 step 10, owner
// decisions 2026-12-12): one cost basis for the session, unknown never 0, all
// turns visible, one slider.

const NO_CREDITS = { known: false as const, reason: "no AI Credits" };
const credits = (value: number | null): TurnUsage["costAiCredits"] => (value === null ? NO_CREDITS : { known: true, value });
const priced = (amount: number, currency: "USD" | "AI_CREDITS" = "USD"): CostFigure => ({ known: true, amount, currency, basis: "priced", priceVersionIds: ["v1"] });

function turn(usage: Partial<TurnUsage>, extra: Partial<Turn> = {}): Turn {
  const base = makeTurn();
  return { ...base, ...extra, usage: { ...base.usage, ...usage } };
}

const series = (costs: (number | null)[], basis: ScrubberSeries["basis"] = "billed", compactions: number[] = []): ScrubberSeries => ({
  basis,
  currency: basis === "billed" ? "AI_CREDITS" : "USD",
  turns: costs.map((cost, index) => ({ cost, compaction: compactions.includes(index) })),
});

describe("scrubberSeries: one basis for the whole session", () => {
  it("takes billed AI Credits where the log has them", () => {
    const result = scrubberSeries([turn({ costAiCredits: credits(2) }), turn({ costAiCredits: credits(null), pricedCost: priced(1) })]);
    expect(result.basis).toBe("billed");
    expect(result.currency).toBe("AI_CREDITS");
    // The second turn has a priced figure only: drawn unknown, not mixed in.
    expect(result.turns.map((one) => one.cost)).toEqual([2, null]);
  });

  it("takes the cost the log reports when no turn is billed", () => {
    const result = scrubberSeries([
      turn({ costAiCredits: credits(null), reportedCostUsd: { known: true, value: 0.25 } }),
      turn({ costAiCredits: credits(null), reportedCostUsd: { known: false, reason: "no cost line" } }),
    ]);
    expect(result).toMatchObject({ basis: "reported", currency: "USD" });
    expect(result.turns.map((one) => one.cost)).toEqual([0.25, null]);
  });

  it("takes the priced cost when nothing is billed or reported (Claude Code)", () => {
    const result = scrubberSeries([turn({ costAiCredits: credits(null), pricedCost: priced(0.5) }), turn({ costAiCredits: credits(null), pricedCost: { known: false, reason: "no model" } })]);
    expect(result).toMatchObject({ basis: "priced", currency: "USD" });
    expect(result.turns.map((one) => one.cost)).toEqual([0.5, null]);
  });

  it("has no basis when no turn has any cost, and every turn is unknown", () => {
    const result = scrubberSeries([turn({ costAiCredits: credits(null) }), turn({ costAiCredits: credits(null) })]);
    expect(result.basis).toBeNull();
    expect(result.turns.map((one) => one.cost)).toEqual([null, null]);
  });

  it("never compares two currencies: a turn priced in another currency is unknown", () => {
    const result = scrubberSeries([turn({ costAiCredits: credits(null), pricedCost: priced(0.5) }), turn({ costAiCredits: credits(null), pricedCost: priced(9, "AI_CREDITS") })]);
    expect(result.currency).toBe("USD");
    expect(result.turns.map((one) => one.cost)).toEqual([0.5, null]);
  });

  it("marks compaction turns", () => {
    const result = scrubberSeries([turn({}), turn({}, { triggeredEvent: "compaction" }), turn({}, { triggeredEvent: "clear" })]);
    expect(result.turns.map((one) => one.compaction)).toEqual([false, true, false]);
  });
});

describe("scrubberCostText names the unit", () => {
  it("writes AI Credits with two decimals", () => {
    expect(scrubberCostText(5.371, series([5.371]))).toBe("5.37 AI Credits");
  });

  it("writes a reported or priced cost in dollars with its basis", () => {
    expect(scrubberCostText(0.42, series([0.42], "reported"))).toBe("$0.42 reported cost");
    expect(scrubberCostText(0.42, series([0.42], "priced"))).toBe("$0.42 priced cost");
  });

  it("writes a priced figure in AI Credits with its basis", () => {
    expect(scrubberCostText(3, { ...series([3], "priced"), currency: "AI_CREDITS" })).toBe("3.00 AI Credits priced cost");
  });

  it("says cost unknown, never 0", () => {
    expect(scrubberCostText(null, series([null]))).toBe("cost unknown");
    expect(scrubberCostText(null, series([null], null))).toBe("cost unknown");
  });
});

describe("scrubberValueText", () => {
  it("is the 1-indexed position and the turn's cost", () => {
    expect(scrubberValueText(series([1, 5.37, 2]), 1)).toBe("Turn 2 of 3: 5.37 AI Credits");
  });

  it("says cost unknown for an unknown turn", () => {
    expect(scrubberValueText(series([1, null]), 1)).toBe("Turn 2 of 2: cost unknown");
  });

  it("adds the compaction", () => {
    expect(scrubberValueText(series([1, 2], "billed", [1]), 1)).toBe("Turn 2 of 2: 2.00 AI Credits, context compacted");
  });
});

describe("scrubberStrip: one column per turn while it fits", () => {
  it("draws each turn on the strip height, with the 2px gap", () => {
    const strip = scrubberStrip(series([1, 2, 4]), 300, 32);
    expect(strip.gap).toBe(2);
    expect(strip.turnsPerColumn).toBe(1);
    expect(strip.columns.map((column) => [column.first, column.last, column.kind, column.height])).toEqual([
      [0, 0, "known", 8],
      [1, 1, "known", 16],
      [2, 2, "known", 32],
    ]);
  });

  it("draws an unknown turn at half height and titles it 'Turn N: cost unknown'", () => {
    const strip = scrubberStrip(series([4, null]), 300, 32);
    expect(strip.columns[1]).toMatchObject({ kind: "unknown", height: 16, title: "Turn 2: cost unknown" });
  });

  it("titles a known turn with its cost and a compaction turn with the compaction", () => {
    const strip = scrubberStrip(series([4, 2], "billed", [1]), 300, 32);
    expect(strip.columns[0]!.title).toBe("Turn 1: 4.00 AI Credits");
    expect(strip.columns[1]).toMatchObject({ compaction: true, title: "Turn 2: 2.00 AI Credits, context compacted" });
  });

  it("drops the gaps when gapped columns would be under 3px", () => {
    // 100 turns in 300px: (300 - 198) / 100 = 1.02px with gaps, 3px without.
    const strip = scrubberStrip(series(new Array(100).fill(1)), 300, 32);
    expect(strip).toMatchObject({ gap: 0, turnsPerColumn: 1 });
    expect(strip.columns).toHaveLength(100);
  });

  it("draws every turn unknown at half height when none has a cost", () => {
    const strip = scrubberStrip(series([null, null, null], null), 300, 32);
    expect(strip.columns.every((column) => column.kind === "unknown" && column.height === 16)).toBe(true);
  });

  it("draws no column for no turns", () => {
    expect(scrubberStrip(series([]), 300, 32).columns).toEqual([]);
  });
});

describe("scrubberStrip: below 1px a turn, neighbors share a column", () => {
  it("shows the highest cost among them and covers every turn", () => {
    // 5 turns in 2px: 3 turns a column.
    const strip = scrubberStrip(series([1, 8, 2, 4, null]), 2, 32);
    expect(strip.turnsPerColumn).toBe(3);
    expect(strip.columns.map((column) => [column.first, column.last, column.kind, column.height])).toEqual([
      [0, 2, "known", 32],
      [3, 4, "known", 16],
    ]);
  });

  it("is unknown only when every turn in it is unknown", () => {
    const strip = scrubberStrip(series([null, null, 4, null]), 2, 32);
    expect(strip.columns.map((column) => column.kind)).toEqual(["unknown", "known"]);
  });

  it("titles the range, the highest cost, and turns of unknown cost", () => {
    const strip = scrubberStrip(series([null, null, 4, null], "billed", [3]), 2, 32);
    expect(strip.columns[0]!.title).toBe("Turns 1–2: cost unknown");
    expect(strip.columns[1]!.title).toBe("Turns 3–4: highest 4.00 AI Credits, some cost unknown, context compacted");
  });

  it("keeps 5,000 turns in at most one column a pixel", () => {
    const strip = scrubberStrip(series(new Array(5000).fill(1)), 900, 32);
    expect(strip.columns.length).toBeLessThanOrEqual(900);
    expect(strip.columns.at(-1)!.last).toBe(4999);
  });
});

describe("scrubberStripWidth", () => {
  it("rounds a measured width down and keeps it in the layout's range", () => {
    expect(scrubberStripWidth(640.7)).toBe(640);
    expect(scrubberStripWidth(0.5)).toBe(1);
    expect(scrubberStripWidth(1e20)).toBe(10000);
  });

  // A hidden strip (a closed view, a display: none parent) reports 0: its
  // columns are not merged into one for a width nobody sees.
  it("uses 600px before the strip is measured or while it has no width", () => {
    expect(scrubberStripWidth(undefined)).toBe(600);
    expect(scrubberStripWidth(0)).toBe(600);
    expect(scrubberStripWidth(-5)).toBe(600);
    expect(scrubberStripWidth(Number.NaN)).toBe(600);
  });
});

describe("turnAtOffset: a click on the strip picks a turn", () => {
  it("maps the x offset to the column under it", () => {
    expect(turnAtOffset(0, 300, 3, 1, 3)).toBe(0);
    expect(turnAtOffset(150, 300, 3, 1, 3)).toBe(1);
    expect(turnAtOffset(299, 300, 3, 1, 3)).toBe(2);
  });

  it("picks the first turn of a shared column", () => {
    expect(turnAtOffset(1.5, 2, 2, 3, 5)).toBe(3);
  });

  it("clamps offsets outside the strip", () => {
    expect(turnAtOffset(-10, 300, 3, 1, 3)).toBe(0);
    expect(turnAtOffset(1e20, 300, 3, 1, 3)).toBe(2);
  });

  it("is null for an empty strip", () => {
    expect(turnAtOffset(10, 300, 0, 1, 0)).toBeNull();
    expect(turnAtOffset(10, 0, 3, 1, 3)).toBeNull();
  });
});

describe("turnForKey: the slider's keys", () => {
  it("moves one turn with the arrow keys and stops at the ends", () => {
    expect(turnForKey("ArrowRight", 2, 5)).toBe(3);
    expect(turnForKey("ArrowLeft", 2, 5)).toBe(1);
    expect(turnForKey("ArrowUp", 2, 5)).toBe(3);
    expect(turnForKey("ArrowDown", 2, 5)).toBe(1);
    expect(turnForKey("ArrowRight", 4, 5)).toBe(4);
    expect(turnForKey("ArrowLeft", 0, 5)).toBe(0);
  });

  it("jumps with Home and End", () => {
    expect(turnForKey("Home", 3, 5)).toBe(0);
    expect(turnForKey("End", 1, 5)).toBe(4);
  });

  it("ignores other keys and an empty session", () => {
    expect(turnForKey("a", 1, 5)).toBeNull();
    expect(turnForKey("ArrowRight", 0, 0)).toBeNull();
  });
});
