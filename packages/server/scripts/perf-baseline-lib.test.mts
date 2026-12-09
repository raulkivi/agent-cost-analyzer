// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  evaluateBudgets,
  formatReport,
  measure,
  parseBaselineArgs,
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
    });
  });

  it("reads every option", () => {
    expect(parseBaselineArgs(["--sizes", "3x4", "--attempts", "5", "--seed", "7", "--json", "out.json"])).toEqual({
      sizes: [{ sessions: 3, turnsPerSession: 4 }],
      attempts: 5,
      seed: 7,
      jsonPath: "out.json",
    });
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
    const results = await runBaseline({ dir, sizes: [{ sessions: 3, turnsPerSession: 4 }], attempts: 2, seed: 1 });
    expect(results).toHaveLength(1);
    const [size] = results;
    expect(size?.counts).toEqual({ sessionsListed: 3, turnsInDetail: 4, insightsSessions: 3, costSeriesTurns: 12 });
    expect(size?.calls.map((call) => call.name)).toEqual(["session-list", "session-detail", "dashboard-insights", "dashboard-cost-series"]);
    for (const call of size?.calls ?? []) {
      expect(call.attemptsMs).toHaveLength(2);
      for (const value of [call.bestMs, call.medianMs, ...call.attemptsMs]) {
        expect(Number.isFinite(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
