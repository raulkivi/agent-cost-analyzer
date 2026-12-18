// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// CS16's per-repository check (repository-moved-turns-lib.mts): which
// repositories a turn run in another folder touches, and what their cost
// series must show at turn level. Synthetic repository keys only.
import { describe, expect, it } from "vitest";
import { mayHaveMovedTurns, movedTurns, type SessionTurns, type TurnPlace } from "./repository-moved-turns-lib.mjs";

describe("mayHaveMovedTurns (a session's lines record more than one folder and branch)", () => {
  it("is false when every line with a folder records the same folder and branch", () => {
    expect(mayHaveMovedTurns([])).toBe(false);
    expect(mayHaveMovedTurns([{ type: "summary" }, { cwd: "/w/a", gitBranch: "main" }, { cwd: " /w/a ", gitBranch: "main" }, { type: "user" }])).toBe(false);
    expect(mayHaveMovedTurns([{ cwd: "/w/a" }, { cwd: "/w/a", gitBranch: "" }])).toBe(false);
  });

  it("is true when a line records another folder or another branch", () => {
    expect(mayHaveMovedTurns([{ cwd: "/w/a", gitBranch: "main" }, { cwd: "/w/b", gitBranch: "main" }])).toBe(true);
    expect(mayHaveMovedTurns([{ cwd: "/w/a", gitBranch: "main" }, { cwd: "/w/a", gitBranch: "topic" }])).toBe(true);
    expect(mayHaveMovedTurns([{ cwd: "/w/a" }, { cwd: "/w/a", gitBranch: "main" }])).toBe(true);
  });

  it("ignores a blank or non-text folder", () => {
    expect(mayHaveMovedTurns([{ cwd: "/w/a" }, { cwd: "  " }, { cwd: 7 }])).toBe(false);
  });
});

const stay: TurnPlace = { moved: false };
const to = (repository: string | null): TurnPlace => ({ moved: true, repository });
const session = (repository: string | null, places: readonly TurnPlace[], priced: readonly (number | null)[]): SessionTurns => ({ repository, places, priced });

describe("movedTurns", () => {
  it("touches nothing when no turn ran in another folder", () => {
    const result = movedTurns([session("github.com/org/a", [stay, stay], [1, 2]), session("local:b", [stay], [0.5]), session(null, [stay], [3])]);
    expect(result.sessionsWithMovedTurns).toBe(0);
    expect([...result.touched]).toEqual([]);
  });

  it("a turn moved out: the session's own repository keeps its other turns, the turn counts where it ran", () => {
    const result = movedTurns([session("github.com/org/a", [stay, to("github.com/org/b")], [1, 2]), session("github.com/org/a", [stay], [0.5])]);
    expect(result.sessionsWithMovedTurns).toBe(1);
    expect(result.touched.get("github.com/org/a")).toEqual({ sessions: 2, usd: 1.5 });
    expect(result.touched.get("github.com/org/b")).toEqual({ sessions: 1, usd: 2 });
    expect(result.touched.size).toBe(2);
  });

  it("a turn moved in from a session of another repository counts that session there too", () => {
    const result = movedTurns([session("local:b", [to("github.com/org/a"), stay], [3, 1]), session("github.com/org/a", [stay, stay], [0.5, 0.25])]);
    expect(result.touched.get("github.com/org/a")).toEqual({ sessions: 2, usd: 3.75 });
    expect(result.touched.get("local:b")).toEqual({ sessions: 1, usd: 1 });
  });

  it("a session whose turns all moved leaves its own repository without it", () => {
    const result = movedTurns([session("github.com/org/a", [to("path:c"), to("path:c")], [1, 2])]);
    expect(result.touched.get("github.com/org/a")).toEqual({ sessions: 0, usd: 0 });
    expect(result.touched.get("path:c")).toEqual({ sessions: 1, usd: 3 });
  });

  it("a turn whose folder resolves to no repository counts in none", () => {
    const result = movedTurns([session("github.com/org/a", [to(null), stay], [1, 2])]);
    expect([...result.touched]).toEqual([["github.com/org/a", { sessions: 1, usd: 2 }]]);
    expect(result.sessionsWithMovedTurns).toBe(1);
  });

  it("an unattributed session's moved turn touches only the repository it ran in", () => {
    const result = movedTurns([session(null, [stay, to("github.com/org/a")], [1, 2])]);
    expect([...result.touched]).toEqual([["github.com/org/a", { sessions: 1, usd: 2 }]]);
  });

  it("a turn moved to another folder of the same repository touches it, with the same sums", () => {
    const result = movedTurns([session("github.com/org/a", [stay, to("github.com/org/a")], [1, 2])]);
    expect([...result.touched]).toEqual([["github.com/org/a", { sessions: 1, usd: 3 }]]);
  });

  it("an unpriced turn still places its session but adds no amount (unknown, never 0)", () => {
    const result = movedTurns([session("github.com/org/a", [stay, to("github.com/org/b")], [1, null])]);
    expect(result.touched.get("github.com/org/b")).toEqual({ sessions: 1, usd: 0 });
  });

  it("an untouched session without turns adds no session to a touched repository", () => {
    const result = movedTurns([session("github.com/org/a", [stay, to("github.com/org/b")], [1, 2]), session("github.com/org/b", [], [])]);
    expect(result.touched.get("github.com/org/b")).toEqual({ sessions: 1, usd: 2 });
  });

  it("gives no turn-level figure where a session with moved turns can't be lined up with the oracle's turns", () => {
    const result = movedTurns([session("github.com/org/a", [stay, to("github.com/org/b")], [1]), session("github.com/org/c", [stay], [1, 2])]);
    expect(result.touched.get("github.com/org/a")).toBeNull();
    expect(result.touched.get("github.com/org/b")).toBeNull();
    expect(result.touched.has("github.com/org/c")).toBe(false);
    expect(result.sessionsWithMovedTurns).toBe(1);
  });
});
