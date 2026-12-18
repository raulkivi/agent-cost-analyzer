// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { billed, costs, priced } from "../../test-support/cost-cube-fakes.js";
import { sessionStartCubeSource, turnIn } from "../../test-support/session-start-cube-source.js";
import type { CostCubeRow } from "./cost-cube.js";
import { CostAnalysisService } from "./cost-analysis-service.js";

// A period holds every turn dated in it, whatever the start date of its
// session: the series, project, repository, comparison and observed price
// change tools read sessions with no lower bound on their start.

const view = { basis: "preferred", pricing: "as-of-use", currency: "native" } as const;
const OCTOBER = { since: "2026-10-01", until: "2026-10-31" };

function serviceOver(rows: CostCubeRow[], undatedTurns = 0) {
  const { source, requests } = sessionStartCubeSource(rows, undatedTurns);
  const service = new CostAnalysisService({ cubes: source, projects: { projectName: (id) => (id === "app" ? "App" : undefined) } });
  return { service, requests };
}

// Turns of one session that started on `start`, dated by `dates`.
const turnsOf = (session: string, start: string, ...dates: string[]) => dates.map((date) => turnIn(session, start, date));

// The same rows through each tool: its count of the turns in October.
const tools: { name: string; turns: (rows: CostCubeRow[], undated?: number) => Promise<number> }[] = [
  {
    name: "the cost series",
    turns: async (rows, undated) => (await serviceOver(rows, undated).service.getTimeSeries({ ...view, bucket: "month", ...OCTOBER })).turns,
  },
  {
    name: "get_repository_cost",
    turns: async (rows, undated) =>
      (await serviceOver(rows, undated).service.getRepositoryCost({ ...view, bucket: "month", repository: "github.com/acme/app", ...OCTOBER })).turns,
  },
  {
    name: "get_project_cost",
    turns: async (rows, undated) => (await serviceOver(rows, undated).service.getProjectCost({ ...view, bucket: "month", projectId: "app", ...OCTOBER }))!.turns,
  },
  {
    name: "compare_costs (compared period)",
    turns: async (rows, undated) =>
      (await serviceOver(rows, undated).service.compare({ ...view, groupBy: "project", ids: ["app"], comparePeriod: "previous", ...OCTOBER })).rows[0]!.turns,
  },
];

describe.each(tools)("$name", ({ turns }) => {
  it("counts turns dated in the range from a session that started before it", async () => {
    expect(await turns([...turnsOf("old", "2026-07-20", "2026-10-02", "2026-10-03"), turnIn("old", "2026-07-20", "2026-10-04", false)])).toBe(3);
  });

  it("counts only the turns dated inside the range for a session that started before it", async () => {
    expect(await turns(turnsOf("old", "2026-07-20", "2026-07-25", "2026-09-15", "2026-10-10", "2026-11-02"))).toBe(1);
  });

  it("counts a turn dated in the range from a session that started inside it", async () => {
    expect(await turns(turnsOf("mid", "2026-10-30", "2026-10-30", "2026-10-31"))).toBe(2);
  });

  it("leaves out a session that started after the range's end", async () => {
    expect(await turns(turnsOf("late", "2026-11-01", "2026-11-01", "2026-11-05"))).toBe(0);
  });

  it("counts the first and last day, not the day before or after", async () => {
    expect(await turns(turnsOf("s", "2026-09-01", "2026-09-30", "2026-10-01", "2026-10-31", "2026-11-01"))).toBe(2);
  });

  it("leaves a turn with no date out of every count", async () => {
    expect(await turns(turnsOf("s", "2026-10-01", "2026-10-05"), 3)).toBe(1);
  });
});

describe("compare_costs previous period", () => {
  it("counts turns dated in the previous period from a session that started before it", async () => {
    // October's previous period is 2026-08-31..2026-09-30.
    const { service } = serviceOver([...turnsOf("old", "2026-07-20", "2026-08-30", "2026-08-31", "2026-09-30", "2026-10-01")]);
    const comparison = await service.compare({ ...view, groupBy: "project", ids: ["app"], comparePeriod: "previous", ...OCTOBER });
    expect([comparison.rows[0]!.turns, comparison.rows[0]!.previous.turns]).toEqual([1, 2]);
  });
});

describe("the cost series' own range", () => {
  it("starts at the requested since, with no cost from turns dated before it and a cumulative total that starts there", async () => {
    const { service, requests } = serviceOver(turnsOf("old", "2026-07-20", "2026-07-25", "2026-08-10", "2026-09-10", "2026-10-10"));
    const series = await service.getTimeSeries({ ...view, bucket: "month", since: "2026-08-01", until: "2026-10-31" });
    expect(requests).toEqual([{ until: "2026-10-31" }]);
    expect(series).toMatchObject({ since: "2026-08-01", until: "2026-10-31", turns: 3, sessions: 1 });
    expect(series.points.map((point) => [point.period, point.turns, point.cumulative.amounts[0]?.amount])).toEqual([
      ["2026-08", 1, 10],
      ["2026-09", 1, 20],
      ["2026-10", 1, 30],
    ]);
  });

  it("starts at the requested since in an empty first month, and counts a session once per point it has turns in", async () => {
    const { service } = serviceOver(turnsOf("old", "2026-06-20", "2026-09-10", "2026-10-10", "2026-10-11"));
    const series = await service.getTimeSeries({ ...view, bucket: "month", since: "2026-08-01", until: "2026-10-31" });
    expect(series.points.map((point) => [point.period, point.sessions, point.turns, point.cumulative.amounts[0]?.amount])).toEqual([
      ["2026-08", 0, 0, undefined],
      ["2026-09", 1, 1, 10],
      ["2026-10", 1, 2, 30],
    ]);
    expect(series.sessions).toBe(1);
  });
});

describe("get_price_changes observed", () => {
  it("finds a change from turns dated in the range whose session started before it, as of use", async () => {
    const copilot = (session: string, date: string) =>
      Array.from({ length: 20 }, () =>
        turnIn(session, "2026-09-20", date, true, { channel: "github-copilot", model: "claude-sonnet-5.5", cost: costs({ billed: billed(12), priced: priced(10, "gh", "AI_CREDITS") }) }),
      );
    const { service, requests } = serviceOver([...copilot("old", "2026-10-13"), ...copilot("old", "2026-10-20")]);
    const list = await service.getPriceChanges({ ...OCTOBER, kind: "observed" });
    expect(requests).toEqual([{ until: "2026-10-31" }]);
    expect(list.changes.map((change) => [change.kind, change.date])).toEqual([["observed", "2026-10-12"]]);
    expect(list).toMatchObject({ since: "2026-10-01", until: "2026-10-31" });
  });
});
