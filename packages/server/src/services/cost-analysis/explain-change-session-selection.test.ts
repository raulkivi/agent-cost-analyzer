// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { sessionStartCubeSource, turnIn } from "../../test-support/session-start-cube-source.js";
import type { CostCubeRow } from "./cost-cube.js";
import { CostAnalysisService } from "./cost-analysis-service.js";

// explain_cost_change: each period holds every turn dated in it, whatever
// the start date of its session. The fake cube source selects sessions by
// their start the way the Insights dataset does (`since`/`until` bounds).

const AUGUST = { label: "2026-08", since: "2026-08-01", until: "2026-08-31" };
const OCTOBER = { label: "2026-10", since: "2026-10-01", until: "2026-10-31" };

function serviceOver(rows: CostCubeRow[], undatedTurns = 0) {
  const { source, requests } = sessionStartCubeSource(rows, undatedTurns);
  const service = new CostAnalysisService({ cubes: source });
  const explain = () => service.explainChange({ groupBy: "project", id: "app", periodA: AUGUST, periodB: OCTOBER, currency: "native" });
  return { explain, requests };
}

const countsOf = async (rows: CostCubeRow[], undatedTurns = 0) => {
  const { explain } = serviceOver(rows, undatedTurns);
  const variance = await explain();
  const usd = variance.currencies.find((row) => row.currency === "USD");
  return {
    turnsA: usd?.turnsA ?? 0,
    turnsB: usd?.turnsB ?? 0,
    costA: usd?.costA ?? 0,
    costB: usd?.costB ?? 0,
    notExplainedA: variance.notExplained.periodA.turns,
    notExplainedB: variance.notExplained.periodB.turns,
  };
};

describe("explain_cost_change session selection", () => {
  it("counts turns dated in period A from a session that started before period A", async () => {
    const counts = await countsOf([turnIn("old", "2026-07-20", "2026-08-02"), turnIn("old", "2026-07-20", "2026-08-03", false)]);
    expect(counts).toMatchObject({ turnsA: 1, costA: 10, notExplainedA: 1, turnsB: 0, notExplainedB: 0 });
  });

  it("counts only the turns dated inside each period for a session that started before both", async () => {
    const counts = await countsOf([
      turnIn("old", "2026-07-20", "2026-07-25"),
      turnIn("old", "2026-07-20", "2026-08-10"),
      turnIn("old", "2026-07-20", "2026-09-15"),
      turnIn("old", "2026-07-20", "2026-10-10"),
      turnIn("old", "2026-07-20", "2026-11-02"),
    ]);
    expect(counts).toMatchObject({ turnsA: 1, turnsB: 1, costA: 10, costB: 10 });
  });

  it("counts a turn dated in period B from a session that started inside period A", async () => {
    const counts = await countsOf([turnIn("mid", "2026-08-30", "2026-08-30"), turnIn("mid", "2026-08-30", "2026-10-05")]);
    expect(counts).toMatchObject({ turnsA: 1, turnsB: 1 });
  });

  it("leaves out a session that started after period B's end", async () => {
    const counts = await countsOf([turnIn("late", "2026-11-01", "2026-11-01"), turnIn("late", "2026-11-01", "2026-12-01")]);
    expect(counts).toMatchObject({ turnsA: 0, turnsB: 0 });
  });

  it("counts turns on a period's first and last day, not the day before or after", async () => {
    const counts = await countsOf([
      turnIn("s", "2026-07-01", "2026-07-31"),
      turnIn("s", "2026-07-01", "2026-08-01"),
      turnIn("s", "2026-07-01", "2026-08-31"),
      turnIn("s", "2026-07-01", "2026-09-01"),
      turnIn("s", "2026-07-01", "2026-09-30"),
      turnIn("s", "2026-07-01", "2026-10-01"),
      turnIn("s", "2026-07-01", "2026-10-31"),
      turnIn("s", "2026-07-01", "2026-11-01"),
    ]);
    expect(counts).toMatchObject({ turnsA: 2, turnsB: 2 });
  });

  it("counts a turn with no date in neither period", async () => {
    const counts = await countsOf([turnIn("s", "2026-08-01", "2026-08-05")], 1);
    expect(counts).toMatchObject({ turnsA: 1, turnsB: 0, notExplainedA: 0, notExplainedB: 0 });
  });

  it("reads sessions up to period B's end, with no lower bound on their start", async () => {
    const { explain, requests } = serviceOver([turnIn("s", "2026-08-01", "2026-08-05")]);
    await explain();
    expect(requests).toEqual([{ until: "2026-10-31" }]);
  });
});
