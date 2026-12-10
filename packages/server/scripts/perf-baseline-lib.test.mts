// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { COLD_TARGET_MS, REGRESSION_GUARD_MS, TARGET_MS } from "./perf-budgets.mjs";
import {
  CALL_NAMES,
  DEFAULT_SIZES,
  budgetExitCode,
  evaluateBudgetSets,
  evaluateBudgets,
  formatBudgetReport,
  formatReport,
  measure,
  parseBaselineArgs,
  unmeasuredKeys,
  runBaseline,
  toJson,
  writeFixture,
  type SizeResult,
} from "./perf-baseline-lib.mjs";

// A clock that returns the given readings in order, so each attempt's
// duration is the gap between its start and end readings.
function fakeClock(readings: number[]): () => number {
  let index = 0;
  return () => {
    const value = readings[index];
    if (value === undefined) throw new Error("fake clock exhausted");
    index += 1;
    return value;
  };
}

const sample: SizeResult[] = [
  {
    sessions: 2,
    turnsPerSession: 3,
    counts: { sessionsListed: 2, turnsInDetail: 3, insightsSessions: 2, costSeriesTurns: 6 },
    calls: [
      { name: "session-list", attemptsMs: [12.34, 10.01, 11], bestMs: 10.01, medianMs: 11 },
      { name: "session-detail", attemptsMs: [1.5, 2.5], bestMs: 1.5, medianMs: 2 },
    ],
  },
];

describe("measure", () => {
  it("returns best and median for an odd attempt count, keeping attempt order", async () => {
    // durations: 30, 10, 20
    const result = await measure("x", async () => undefined, { attempts: 3, now: fakeClock([0, 30, 100, 110, 200, 220]) });
    expect(result).toEqual({ name: "x", attemptsMs: [30, 10, 20], bestMs: 10, medianMs: 20 });
  });

  it("averages the two middle values for an even attempt count", async () => {
    // durations: 40, 10, 20, 30
    const result = await measure("x", async () => undefined, { attempts: 4, now: fakeClock([0, 40, 0, 10, 0, 20, 0, 30]) });
    expect(result.bestMs).toBe(10);
    expect(result.medianMs).toBe(25);
    expect(result.attemptsMs).toEqual([40, 10, 20, 30]);
  });

  it("runs the function once per attempt", async () => {
    let calls = 0;
    await measure("x", async () => { calls += 1; }, { attempts: 5, now: fakeClock(Array.from({ length: 10 }, (_, i) => i)) });
    expect(calls).toBe(5);
  });

  it("awaits the function before reading the end time", async () => {
    let finished = false;
    const readings: boolean[] = [];
    const now = () => { readings.push(finished); return 0; };
    await measure("x", async () => { await Promise.resolve(); finished = true; }, { attempts: 1, now });
    expect(readings).toEqual([false, true]);
  });

  // Task 6.2b: the cold series builds a new service before each attempt, and
  // that build must not count as the call's time.
  it("runs prepare before each attempt, outside the timed span", async () => {
    const events: string[] = [];
    let clock = 0;
    const now = () => {
      events.push(`clock ${clock}`);
      return clock;
    };
    const result = await measure(
      "x",
      async () => {
        events.push("run");
        clock += 5;
      },
      {
        attempts: 2,
        now,
        prepare: async () => {
          events.push("prepare");
          clock += 1000;
        },
      },
    );
    expect(events).toEqual(["prepare", "clock 1000", "run", "clock 1005", "prepare", "clock 2005", "run", "clock 2010"]);
    expect(result.attemptsMs).toEqual([5, 5]);
  });

  it("propagates a failure of the measured function", async () => {
    await expect(measure("x", async () => { throw new Error("boom"); }, { attempts: 1 })).rejects.toThrow("boom");
  });

  it.each([1, 20])("accepts attempts %s", async (attempts) => {
    const result = await measure("x", async () => undefined, { attempts });
    expect(result.attemptsMs).toHaveLength(attempts);
  });

  it.each([0, -1, 21, 1.5, NaN, Infinity, 1e20, -1e20])("rejects attempts %s before running anything", async (attempts) => {
    let ran = false;
    await expect(measure("x", async () => { ran = true; }, { attempts })).rejects.toThrow(RangeError);
    expect(ran).toBe(false);
  });
});

describe("formatReport", () => {
  it("renders one Markdown table row per call", () => {
    expect(formatReport(sample)).toBe(
      [
        "| Size (sessions x turns) | Call | Best ms | Median ms | Attempts |",
        "| --- | --- | ---: | ---: | ---: |",
        "| 2x3 | session-list | 10.0 | 11.0 | 3 |",
        "| 2x3 | session-detail | 1.5 | 2.0 | 2 |",
        "",
      ].join("\n"),
    );
  });
});

describe("toJson", () => {
  it("has a stable shape and omits generatedAt unless given", () => {
    expect(toJson(sample, { node: "v0.0.0" })).toEqual({
      node: "v0.0.0",
      sizes: [
        {
          sessions: 2,
          turnsPerSession: 3,
          counts: { sessionsListed: 2, turnsInDetail: 3, insightsSessions: 2, costSeriesTurns: 6 },
          calls: [
            { name: "session-list", bestMs: 10.01, medianMs: 11, attemptsMs: [12.34, 10.01, 11] },
            { name: "session-detail", bestMs: 1.5, medianMs: 2, attemptsMs: [1.5, 2.5] },
          ],
        },
      ],
    });
    expect(toJson(sample, { node: "v0.0.0", generatedAt: "2026-12-09T00:00:00Z" }).generatedAt).toBe("2026-12-09T00:00:00Z");
  });
});

describe("evaluateBudgets", () => {
  it("passes with no budgets and reports nothing", () => {
    expect(evaluateBudgets(sample, {})).toEqual({ ok: true, results: [] });
  });

  // One rule everywhere (the extension's performance-budgets.ts too): a
  // budget is met only when the best time is strictly under it.
  it("meets a budget one step below the limit, misses it at and above the limit", () => {
    const withLimit = (budget: number) => evaluateBudgets(sample, { "2x3:session-list": budget }).results[0]?.withinBudget;
    expect(withLimit(10.02)).toBe(true);
    expect(withLimit(10.01)).toBe(false);
    expect(withLimit(10)).toBe(false);
  });

  it.each(["2000:session-list", "2000x:session-list", "x20:session-list", "2x3:", "2x3:unknown-call", "2x3 :session-list", "session-list"])(
    "rejects the malformed or unknown key %j",
    (key) => {
      expect(() => evaluateBudgets(sample, { [key]: 10 })).toThrow(RangeError);
    },
  );

  it("meets a budget when the best time is under it", () => {
    const report = evaluateBudgets(sample, { "2x3:session-list": 20 });
    expect(report).toEqual({ ok: true, results: [{ key: "2x3:session-list", budgetMs: 20, actualMs: 10.01, withinBudget: true }] });
  });

  it("misses a budget when the best time is not under it", () => {
    const report = evaluateBudgets(sample, { "2x3:session-list": 10.01 });
    expect(report.ok).toBe(false);
    expect(report.results[0]?.withinBudget).toBe(false);
  });

  it("never reports an unmeasured budget as met", () => {
    const report = evaluateBudgets(sample, { "9x9:session-list": 1000 });
    expect(report).toEqual({ ok: false, results: [{ key: "9x9:session-list", budgetMs: 1000, actualMs: null, withinBudget: false }] });
  });

  it.each([0, -1, NaN, Infinity, 1e20, 3_600_001])("rejects budget %s", (budget) => {
    expect(() => evaluateBudgets(sample, { "2x3:session-list": budget })).toThrow(RangeError);
  });
});

describe("parseBaselineArgs", () => {
  it("defaults to 200x20,2000x20, 3 attempts and seed 1", () => {
    expect(parseBaselineArgs([])).toEqual({
      sizes: [{ sessions: 200, turnsPerSession: 20 }, { sessions: 2000, turnsPerSession: 20 }],
      attempts: 3,
      seed: 1,
      jsonPath: undefined,
      enforce: false,
    });
  });

  it("reads every option", () => {
    expect(parseBaselineArgs(["--sizes", "3x4", "--attempts", "5", "--seed", "7", "--json", "out.json"])).toEqual({
      sizes: [{ sessions: 3, turnsPerSession: 4 }],
      attempts: 5,
      seed: 7,
      jsonPath: "out.json",
      enforce: false,
    });
  });

  it("takes --enforce as a flag without a value, anywhere in the arguments", () => {
    expect(parseBaselineArgs(["--enforce"]).enforce).toBe(true);
    const args = parseBaselineArgs(["--attempts", "2", "--enforce", "--seed", "3"]);
    expect(args).toMatchObject({ attempts: 2, seed: 3, enforce: true });
  });

  it.each([
    [["--attempts", "0"]],
    [["--attempts", "21"]],
    [["--attempts", "1.5"]],
    [["--attempts", "1e20"]],
    [["--attempts"]],
    [["--sizes", "abc"]],
    [["--sizes", "0x5"]],
    [["--sizes", "20001x5"]],
    [["--sizes", "5x501"]],
    [["--sizes", "99999999999999999999x5"]],
    [["--sizes", ""]],
    [["--sizes", "3x4,"]],
    [["--seed", "-1"]],
    [["--seed", "4294967296"]],
    [["--json"]],
    [["--bogus", "1"]],
    [["stray"]],
  ])("rejects %j with a usage error", (argv) => {
    expect(() => parseBaselineArgs(argv)).toThrow(RangeError);
  });
});

describe("runBaseline and writeFixture", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });
  const tempDir = (): string => {
    const dir = mkdtempSync(path.join(tmpdir(), "perf-baseline-test-"));
    dirs.push(dir);
    return dir;
  };

  it("writes generated files under the directory", () => {
    const dir = tempDir();
    writeFixture([{ path: "p/a.jsonl", content: "x\n" }], dir);
    expect(readFileSync(path.join(dir, "p", "a.jsonl"), "utf8")).toBe("x\n");
  });

  it("refuses a path that escapes the directory", () => {
    const dir = tempDir();
    expect(() => writeFixture([{ path: "../evil.jsonl", content: "x" }], dir)).toThrow(RangeError);
    expect(existsSync(path.join(dir, "..", "evil.jsonl"))).toBe(false);
  });

  it.each([-1, 1.5, NaN, 60_001, 1e20])("rejects a settle wait of %s ms before generating anything", async (settleMs) => {
    const dir = tempDir();
    await expect(runBaseline({ dir, sizes: [{ sessions: 1, turnsPerSession: 1 }], attempts: 1, seed: 1, settleMs })).rejects.toThrow(RangeError);
    expect(existsSync(path.join(dir, "1x1"))).toBe(false);
  });

  it.each([0, 21, 1.5, NaN, 1e20])("rejects attempts %s before generating anything", async (attempts) => {
    const dir = tempDir();
    await expect(runBaseline({ dir, sizes: [{ sessions: 1, turnsPerSession: 1 }], attempts, seed: 1 })).rejects.toThrow(RangeError);
    expect(existsSync(path.join(dir, "1x1"))).toBe(false);
  });

  it.each([[[]], [[{ sessions: 0, turnsPerSession: 1 }]], [[{ sessions: 1e20, turnsPerSession: 1 }]], [[{ sessions: 1, turnsPerSession: 501 }]]])(
    "rejects sizes %j",
    async (sizes) => {
      await expect(runBaseline({ dir: tempDir(), sizes, attempts: 1, seed: 1 })).rejects.toThrow(RangeError);
    },
  );

  it("runs the real service over a 3x4 fixture and proves the calls hit it", async () => {
    const dir = tempDir();
    const results = await runBaseline({ dir, sizes: [{ sessions: 3, turnsPerSession: 4 }], attempts: 2, seed: 1, settleMs: 0 });
    expect(results).toHaveLength(1);
    const [size] = results;
    expect(size?.counts).toEqual({ sessionsListed: 3, turnsInDetail: 4, insightsSessions: 3, costSeriesTurns: 12 });
    expect(size?.calls.map((call) => call.name)).toEqual([...CALL_NAMES]);
    for (const call of size?.calls ?? []) {
      expect(call.attemptsMs).toHaveLength(2);
      for (const value of [call.bestMs, call.medianMs, ...call.attemptsMs]) {
        expect(Number.isFinite(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe("budget sets", () => {
  const guard = { "2x3:session-list": 20, "2x3:session-detail": 1.5, "9x9:session-list": 5 };
  const targets = { "2x3:session-list": 5 };
  const coldTargets = { "2x3:session-detail": 2 };

  it("evaluates both sets against the same measurements", () => {
    const sets = evaluateBudgetSets(sample, { guard, targets, coldTargets });
    expect(sets.guard.results.map((entry) => entry.withinBudget)).toEqual([true, false, false]);
    expect(sets.targets.results.map((entry) => entry.withinBudget)).toEqual([false]);
    expect(sets.coldTargets.results.map((entry) => entry.withinBudget)).toEqual([true]);
  });

  it("lists the keys that were not measured", () => {
    const sets = evaluateBudgetSets(sample, { guard, targets, coldTargets });
    expect(unmeasuredKeys(sets.guard)).toEqual(["9x9:session-list"]);
    expect(unmeasuredKeys(sets.targets)).toEqual([]);
  });

  it("exits 0 without --enforce whatever the guard says", () => {
    expect(budgetExitCode(evaluateBudgetSets(sample, { guard, targets, coldTargets }).guard, false)).toBe(0);
  });

  it("exits 1 with --enforce when a guard is missed or not measured", () => {
    expect(budgetExitCode(evaluateBudgets(sample, { "2x3:session-detail": 1.5 }), true)).toBe(1);
    expect(budgetExitCode(evaluateBudgets(sample, { "9x9:session-list": 5 }), true)).toBe(1);
  });

  it("exits 0 with --enforce when every guard is met", () => {
    expect(budgetExitCode(evaluateBudgets(sample, { "2x3:session-list": 20 }), true)).toBe(0);
  });

  it("never lets a missed target change the exit code", () => {
    const sets = evaluateBudgetSets(sample, {
      guard: { "2x3:session-list": 20 },
      targets: { "2x3:session-list": 1 },
      coldTargets: { "2x3:session-list": 1 },
    });
    expect(sets.targets.ok).toBe(false);
    expect(sets.coldTargets.ok).toBe(false);
    expect(budgetExitCode(sets.guard, true)).toBe(0);
  });

  it("renders the three tables as Markdown with words for each status", () => {
    const markdown = formatBudgetReport(evaluateBudgetSets(sample, { guard, targets, coldTargets }));
    expect(markdown).toBe(
      [
        "#### Regression guard (fails the build)",
        "",
        "| Size (sessions x turns) | Call | Limit ms | Best ms | Status |",
        "| --- | --- | ---: | ---: | --- |",
        "| 2x3 | session-list | 20.0 | 10.0 | met |",
        "| 2x3 | session-detail | 1.5 | 1.5 | missed |",
        "| 9x9 | session-list | 5.0 | n/a | not measured |",
        "",
        "#### Targets on repeat calls (reported only)",
        "",
        "| Size (sessions x turns) | Call | Limit ms | Best ms | Status |",
        "| --- | --- | ---: | ---: | --- |",
        "| 2x3 | session-list | 5.0 | 10.0 | missed |",
        "",
        "#### Targets on first calls (reported only)",
        "",
        "| Size (sessions x turns) | Call | Limit ms | Best ms | Status |",
        "| --- | --- | ---: | ---: | --- |",
        "| 2x3 | session-detail | 2.0 | 1.5 | met |",
        "",
      ].join("\n"),
    );
  });

  it.each([0, -1, NaN, 1e20, 3_600_001])("rejects a limit of %s in any set", (limit) => {
    expect(() => evaluateBudgetSets(sample, { guard: { "2x3:session-list": limit }, targets: {}, coldTargets: {} })).toThrow(RangeError);
    expect(() => evaluateBudgetSets(sample, { guard: {}, targets: { "2x3:session-list": limit }, coldTargets: {} })).toThrow(RangeError);
    expect(() => evaluateBudgetSets(sample, { guard: {}, targets: {}, coldTargets: { "2x3:session-list": limit } })).toThrow(RangeError);
  });
});

describe("perf-budgets.mts", () => {
  it("passes its own validation", () => {
    expect(() => evaluateBudgets([], REGRESSION_GUARD_MS)).not.toThrow();
    expect(() => evaluateBudgets([], TARGET_MS)).not.toThrow();
    expect(() => evaluateBudgets([], COLD_TARGET_MS)).not.toThrow();
  });

  // Owner decision 1 "meanwhile" (session-cache.md §10): the phase 6 targets
  // apply to repeat calls; the same limits on first calls are reported only.
  it("aims the targets at the warm calls, and reports the same limits on the cold ones", () => {
    const warm = Object.keys(TARGET_MS).sort();
    expect(warm).toEqual(
      ["2000x20:dashboard-cost-series-warm", "2000x20:dashboard-insights-warm", "2000x20:session-detail-warm", "2000x20:session-list-warm"],
    );
    for (const key of warm) expect(COLD_TARGET_MS[key.replace(/-warm$/, "")]).toBe(TARGET_MS[key]);
    expect(Object.keys(COLD_TARGET_MS)).toHaveLength(4);
  });

  it("names only calls that runBaseline measures, at default sizes", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "perf-budgets-test-"));
    try {
      const [size] = await runBaseline({ dir, sizes: [{ sessions: 1, turnsPerSession: 1 }], attempts: 1, seed: 1, settleMs: 0 });
      const measuredCalls = new Set(size?.calls.map((call) => call.name));
      const defaultSizes = new Set(DEFAULT_SIZES.map((entry) => `${entry.sessions}x${entry.turnsPerSession}`));
      for (const key of [...Object.keys(REGRESSION_GUARD_MS), ...Object.keys(TARGET_MS), ...Object.keys(COLD_TARGET_MS)]) {
        const [sizeLabel, call] = key.split(":") as [string, string];
        expect(defaultSizes.has(sizeLabel), key).toBe(true);
        expect(measuredCalls.has(call), key).toBe(true);
        expect(CALL_NAMES as readonly string[], key).toContain(call);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("has a guard for every call at every default size", () => {
    const expected = DEFAULT_SIZES.flatMap((entry) => CALL_NAMES.map((call) => `${entry.sessions}x${entry.turnsPerSession}:${call}`));
    expect(Object.keys(REGRESSION_GUARD_MS).sort()).toEqual([...expected].sort());
  });
});

describe("CALL_NAMES", () => {
  // Design §8: the existing names stay the cold series; the warm series is a
  // second call on the same service.
  it("names the cold calls first, then their warm repeats", () => {
    expect(CALL_NAMES).toEqual([
      "session-list",
      "session-detail",
      "dashboard-insights",
      "dashboard-cost-series",
      "session-list-warm",
      "session-detail-warm",
      "dashboard-insights-warm",
      "dashboard-cost-series-warm",
    ]);
  });
});
