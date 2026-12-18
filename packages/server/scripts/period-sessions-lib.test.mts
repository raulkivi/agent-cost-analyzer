// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The period rule of the cost tools (period-sessions-lib.mts): sessions started
// by the period's end, the most recent per provider; turns dated in the period.
// Synthetic dates only.
import { describe, expect, it } from "vitest";
import { mostRecentStartedBy, turnsDatedIn, type StartedSession } from "./period-sessions-lib.mjs";

const s = (provider: string, start: string | null, name: string): StartedSession<string> => ({ provider, start, item: name });
const names = (sessions: readonly StartedSession<string>[]) => sessions.map((x) => x.item);

describe("mostRecentStartedBy (sessions the cost tools read: no lower bound on the start)", () => {
  it("keeps sessions started on or before the end date, however early", () => {
    const kept = mostRecentStartedBy([s("p", "2020-01-01T00:00:00Z", "old"), s("p", "2026-03-31T23:59:59Z", "last day"), s("p", "2026-04-01T00:00:00Z", "after")], "2026-03-31", 10);
    expect(names(kept)).toEqual(["last day", "old"]);
  });

  it("drops a session with no start", () => {
    expect(mostRecentStartedBy([s("p", null, "none")], "2026-03-31", 10)).toEqual([]);
  });

  it("keeps the most recent `limit` per provider, newest first", () => {
    const kept = mostRecentStartedBy([s("a", "2026-01-01", "a1"), s("a", "2026-01-03", "a3"), s("a", "2026-01-02", "a2"), s("b", "2025-01-01", "b1")], "2026-12-31", 2);
    expect(names(kept)).toEqual(["a3", "a2", "b1"]);
  });

  it("does not let a session after the end date use up the limit", () => {
    const kept = mostRecentStartedBy([s("a", "2027-01-01", "late"), s("a", "2026-01-01", "in")], "2026-12-31", 1);
    expect(names(kept)).toEqual(["in"]);
  });
});

describe("turnsDatedIn (a period holds the turns dated inside it)", () => {
  const at = (day: string | null) => ({ at: day });
  it("keeps turns dated from the first to the last day, inclusive", () => {
    const turns = [at("2025-12-31T23:59:59Z"), at("2026-01-01T00:00:00Z"), at("2026-06-30T12:00:00Z"), at("2026-12-31T23:59:59Z"), at("2027-01-01T00:00:00Z")];
    expect(turnsDatedIn(turns, "2026-01-01", "2026-12-31")).toEqual(turns.slice(1, 4));
  });

  it("drops a turn with no date", () => {
    expect(turnsDatedIn([at(null)], "2026-01-01", "2026-12-31")).toEqual([]);
  });
});
