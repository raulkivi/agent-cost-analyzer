// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { makeTurn } from "../test-support/turn-fixture.js";
import { aiCreditsLineModel } from "./credits-line-model.js";

const credits = (index: number, costAiCredits: ReturnType<typeof makeTurn>["usage"]["costAiCredits"]) => makeTurn({ index, usage: { ...makeTurn().usage, costAiCredits } });

describe("aiCreditsLineModel", () => {
  it("has a point per turn: known credits are known, an unknown turn is unknown with its own reason, never 0", () => {
    const model = aiCreditsLineModel([credits(3, { known: true, value: 0.5 }), credits(4, { known: false, reason: "no data" }), credits(5, { known: true, value: 0 })]);
    expect(model.title).toBe("AI Credits per turn");
    expect(model.periodLabel).toBe("Turn");
    expect(model.unit).toBe("AI_CREDITS");
    expect(model.periods.map((period) => period.label)).toEqual(["3", "4", "5"]);
    expect(model.series[0]!.data.map((datum) => datum.kind)).toEqual(["known", "unknown", "known"]);
    expect(model.series[0]!.data[1]).toMatchObject({ reason: "no data" });
  });

  it("keeps turns whose index repeats apart", () => {
    expect(aiCreditsLineModel([credits(1, { known: true, value: 1 }), credits(1, { known: true, value: 2 })]).periods).toHaveLength(2);
  });
});
