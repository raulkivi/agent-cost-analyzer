// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Acceptance tests for perf-fixture-lib.mts, written from the spec in
// generator-spec.md. Not shown to the implementing agent.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ClaudeCodeLogProvider } from "../src/data-sources/claude-code/claude-code-log-provider.js";
import {
  DEFAULT_START_DATE,
  generatePerfFixture,
  MAX_SEED,
  MAX_SESSIONS,
  MAX_TURNS_PER_SESSION,
  MODELS,
  mulberry32,
} from "./perf-fixture-lib.mjs";

const SONNET = "claude-sonnet-5-5-20261001";
const OPUS = "claude-opus-5-5-20261001";

const GOLDEN_1_1_1 = [
  '{"parentUuid":null,"isSidechain":false,"cwd":"/home/perf/project-0","sessionId":"perf-00001","type":"user","message":{"role":"user","content":[{"type":"text","text":"Perf prompt 1-1."}]},"uuid":"u0","timestamp":"2026-10-10T00:00:00.000Z"}',
  '{"parentUuid":"u0","isSidechain":false,"cwd":"/home/perf/project-0","sessionId":"perf-00001","type":"assistant","message":{"model":"claude-sonnet-5-5-20261001","id":"msg_perf-00001_0a","type":"message","role":"assistant","content":[{"type":"tool_use","id":"toolu_perf-00001_0","name":"Bash","input":{"command":"echo perf-1-1"}}],"usage":{"input_tokens":13,"cache_creation_input_tokens":2637,"cache_read_input_tokens":273,"output_tokens":785}},"uuid":"a0","timestamp":"2026-10-10T00:00:05.000Z"}',
  '{"parentUuid":"a0","isSidechain":false,"cwd":"/home/perf/project-0","sessionId":"perf-00001","type":"user","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_perf-00001_0","content":"perf-1-1","is_error":false}]},"uuid":"r0","timestamp":"2026-10-10T00:00:08.000Z"}',
  '{"parentUuid":"r0","isSidechain":false,"cwd":"/home/perf/project-0","sessionId":"perf-00001","type":"assistant","message":{"model":"claude-sonnet-5-5-20261001","id":"msg_perf-00001_0b","type":"message","role":"assistant","content":[{"type":"text","text":"Perf answer."}],"usage":{"input_tokens":20,"cache_creation_input_tokens":3064,"cache_read_input_tokens":28110,"output_tokens":577}},"uuid":"b0","timestamp":"2026-10-10T00:00:12.000Z"}',
].join("\n") + "\n";

interface Line {
  parentUuid: string | null;
  isSidechain: boolean;
  cwd: string;
  sessionId: string;
  type: "user" | "assistant";
  uuid: string;
  timestamp: string;
  message: { role: string; model?: string; id?: string; content: unknown[]; usage?: Record<string, number> };
}

function linesOf(content: string): Line[] {
  return content.trimEnd().split("\n").map((line) => JSON.parse(line) as Line);
}

function usageTuple(line: Line): [number, number, number, number] {
  const u = line.message.usage!;
  return [u.input_tokens!, u.cache_creation_input_tokens!, u.cache_read_input_tokens!, u.output_tokens!];
}

describe("constants", () => {
  it("exports the documented bounds, default date and models", () => {
    expect(MAX_SESSIONS).toBe(20000);
    expect(MAX_TURNS_PER_SESSION).toBe(500);
    expect(MAX_SEED).toBe(4294967295);
    expect(DEFAULT_START_DATE).toBe("2026-10-10");
    expect([...MODELS]).toEqual([SONNET, OPUS]);
  });
});

describe("mulberry32", () => {
  it("yields the reference sequence for seed 1", () => {
    const next = mulberry32(1);
    expect([next(), next(), next()]).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
  });

  it("yields the reference sequence for seed 0 and for the largest seed", () => {
    const zero = mulberry32(0);
    expect([zero(), zero()]).toEqual([0.26642920868471265, 0.0003297457005828619]);
    const max = mulberry32(4294967295);
    expect([max(), max()]).toEqual([0.8964226141106337, 0.189478256739676]);
  });

  it("yields the reference sequence for seed 42", () => {
    const next = mulberry32(42);
    expect([next(), next(), next(), next()]).toEqual([0.6011037519201636, 0.44829055899754167, 0.8524657934904099, 0.6697340414393693]);
  });

  it("stays in [0, 1) and two generators with one seed stay in step", () => {
    const a = mulberry32(99);
    const b = mulberry32(99);
    for (let i = 0; i < 1000; i += 1) {
      const value = a();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      expect(b()).toBe(value);
    }
  });
});

describe("golden output", () => {
  it("matches the verbatim text for 1 session, 1 turn, seed 1", () => {
    const files = generatePerfFixture({ sessions: 1, turnsPerSession: 1, seed: 1 });
    expect(files).toHaveLength(1);
    expect(files[0]!.path).toBe("-home-perf-project-0/perf-00001.jsonl");
    expect(files[0]!.content).toBe(GOLDEN_1_1_1);
  });

  it("draws input, cache read, cache write, output in that order, not the JSON field order", () => {
    const [file] = generatePerfFixture({ sessions: 1, turnsPerSession: 1, seed: 1 });
    const usage = linesOf(file!.content)[1]!.message.usage!;
    // rng() = 0.6270739405881613, 0.002735721180215478, 0.5274470399599522
    expect(usage.input_tokens).toBe(13);
    expect(usage.cache_read_input_tokens).toBe(273);
    expect(usage.cache_creation_input_tokens).toBe(2637);
  });

  it("matches the per-request usage, models and times for 2 sessions, 2 turns, seed 42", () => {
    const files = generatePerfFixture({ sessions: 2, turnsPerSession: 2, seed: 42 });
    expect(files.map((f) => f.path)).toEqual(["-home-perf-project-0/perf-00001.jsonl", "-home-perf-project-1/perf-00002.jsonl"]);
    const first = linesOf(files[0]!.content);
    expect(first.map((l) => l.uuid)).toEqual(["u0", "a0", "r0", "b0", "u1", "a1", "r1", "b1"]);
    expect(first.map((l) => l.timestamp)).toEqual([
      "2026-10-10T00:00:00.000Z", "2026-10-10T00:00:05.000Z", "2026-10-10T00:00:08.000Z", "2026-10-10T00:00:12.000Z",
      "2026-10-10T00:01:00.000Z", "2026-10-10T00:01:05.000Z", "2026-10-10T00:01:08.000Z", "2026-10-10T00:01:12.000Z",
    ]);
    expect([first[1]!, first[3]!, first[5]!, first[7]!].map(usageTuple)).toEqual([
      [13, 4262, 44829, 536],
      [4, 1366, 52659, 500],
      [18, 1249, 47231, 706],
      [15, 986, 30700, 401],
    ]);
    expect([first[1]!, first[5]!].map((l) => l.message.model)).toEqual([SONNET, OPUS]);
    const second = linesOf(files[1]!.content);
    // The generator is not re-seeded per session: draws continue where session 1 stopped.
    expect([second[1]!, second[3]!, second[5]!, second[7]!].map(usageTuple)).toEqual([
      [14, 19, 61062, 377],
      [17, 2961, 5120, 26],
      [6, 928, 6178, 627],
      [11, 865, 2712, 675],
    ]);
    expect([second[1]!, second[5]!].map((l) => l.message.model)).toEqual([OPUS, SONNET]);
    expect(second[0]!.timestamp).toBe("2026-10-10T01:00:00.000Z");
    expect(second[4]!.timestamp).toBe("2026-10-10T01:01:00.000Z");
    expect(second[1]!.message.id).toBe("msg_perf-00002_0a");
    expect(second[0]!.cwd).toBe("/home/perf/project-1");
  });
});

describe("structure of a larger fixture", () => {
  const files = generatePerfFixture({ sessions: 12, turnsPerSession: 3, seed: 5 });

  it("returns one file per session in session order, not path order", () => {
    expect(files).toHaveLength(12);
    expect(files[5]!.path).toBe("-home-perf-project-0/perf-00006.jsonl");
    expect(files[10]!.path).toBe("-home-perf-project-0/perf-00011.jsonl");
    expect(files.map((f) => f.path.split("/")[1])).toEqual(
      Array.from({ length: 12 }, (_, i) => `perf-${String(i + 1).padStart(5, "0")}.jsonl`),
    );
    expect(files.map((f) => f.path.split("/")[0])).toEqual(
      Array.from({ length: 12 }, (_, i) => `-home-perf-project-${i % 5}`),
    );
  });

  it("uses relative POSIX paths and ends every file with exactly one newline", () => {
    for (const file of files) {
      expect(file.path.startsWith("/")).toBe(false);
      expect(file.path).not.toContain("\\");
      expect(file.content.endsWith("\n")).toBe(true);
      expect(file.content.endsWith("\n\n")).toBe(false);
      expect(file.content.split("\n")).toHaveLength(3 * 4 + 1);
    }
  });

  it("chains parentUuid through every line and names the session and cwd on every line", () => {
    const lines = linesOf(files[7]!.content);
    expect(lines[0]!.parentUuid).toBeNull();
    for (let i = 1; i < lines.length; i += 1) expect(lines[i]!.parentUuid).toBe(lines[i - 1]!.uuid);
    expect(new Set(lines.map((l) => l.sessionId))).toEqual(new Set(["perf-00008"]));
    expect(new Set(lines.map((l) => l.cwd))).toEqual(new Set(["/home/perf/project-2"]));
    expect(lines.every((l) => l.isSidechain === false)).toBe(true);
  });

  it("starts each session an hour after the previous one and each turn a minute after the last", () => {
    expect(linesOf(files[0]!.content).map((l) => l.timestamp).filter((_, i) => i % 4 === 0)).toEqual([
      "2026-10-10T00:00:00.000Z", "2026-10-10T00:01:00.000Z", "2026-10-10T00:02:00.000Z",
    ]);
    expect(linesOf(files[11]!.content)[0]!.timestamp).toBe("2026-10-10T11:00:00.000Z");
  });

  it("cycles the models by session plus turn index", () => {
    const models = linesOf(files[1]!.content).filter((l) => l.type === "assistant").map((l) => l.message.model);
    expect(models).toEqual([OPUS, OPUS, SONNET, SONNET, OPUS, OPUS]);
  });

  it("keeps every token figure inside its range", () => {
    for (const file of files) {
      for (const line of linesOf(file.content)) {
        if (line.type !== "assistant") continue;
        const [input, cacheWrite, cacheRead, output] = usageTuple(line);
        expect(input).toBeGreaterThanOrEqual(1);
        expect(input).toBeLessThanOrEqual(20);
        expect(cacheRead).toBeGreaterThanOrEqual(0);
        expect(cacheRead).toBeLessThanOrEqual(99999);
        expect(cacheWrite).toBeGreaterThanOrEqual(0);
        expect(cacheWrite).toBeLessThanOrEqual(4999);
        expect(output).toBeGreaterThanOrEqual(1);
        expect(output).toBeLessThanOrEqual(800);
      }
    }
  });

  it("makes exactly one tool call per turn", () => {
    const text = files.map((f) => f.content).join("");
    expect(text.split('"type":"tool_use"').length - 1).toBe(12 * 3);
    expect(text.split('"type":"tool_result"').length - 1).toBe(12 * 3);
  });

  it("wraps project folders after 5 sessions", () => {
    expect(generatePerfFixture({ sessions: 6, turnsPerSession: 1, seed: 0 })[5]!.path).toBe("-home-perf-project-0/perf-00006.jsonl");
  });
});

describe("determinism", () => {
  it("returns byte-identical output for equal options", () => {
    const a = generatePerfFixture({ sessions: 7, turnsPerSession: 5, seed: 123 });
    const b = generatePerfFixture({ sessions: 7, turnsPerSession: 5, seed: 123 });
    expect(b).toEqual(a);
  });

  it("changes the usage numbers with the seed but not the paths", () => {
    const a = generatePerfFixture({ sessions: 3, turnsPerSession: 2, seed: 1 });
    const b = generatePerfFixture({ sessions: 3, turnsPerSession: 2, seed: 2 });
    expect(b.map((f) => f.path)).toEqual(a.map((f) => f.path));
    expect(b[0]!.content).not.toBe(a[0]!.content);
  });

  it("is a prefix-stable in sessions: more sessions keep the earlier files unchanged", () => {
    const small = generatePerfFixture({ sessions: 3, turnsPerSession: 2, seed: 8 });
    const large = generatePerfFixture({ sessions: 9, turnsPerSession: 2, seed: 8 });
    expect(large.slice(0, 3)).toEqual(small);
  });

  it("does not read the clock or Math.random", () => {
    const realRandom = Math.random;
    const realNow = Date.now;
    Math.random = () => {
      throw new Error("Math.random used");
    };
    Date.now = () => {
      throw new Error("Date.now used");
    };
    try {
      expect(generatePerfFixture({ sessions: 2, turnsPerSession: 2, seed: 3 })).toHaveLength(2);
    } finally {
      Math.random = realRandom;
      Date.now = realNow;
    }
  });
});

describe("start date", () => {
  it("defaults to 2026-10-10 and honors an explicit date", () => {
    const [file] = generatePerfFixture({ sessions: 1, turnsPerSession: 1, seed: 1, startDate: "2027-02-27" });
    expect(linesOf(file!.content)[0]!.timestamp).toBe("2027-02-27T00:00:00.000Z");
  });

  it("rolls the day over across month ends", () => {
    const files = generatePerfFixture({ sessions: 2, turnsPerSession: 1, seed: 1, startDate: "2027-02-28" });
    expect(linesOf(files[1]!.content)[0]!.timestamp).toBe("2027-02-28T01:00:00.000Z");
    const late = generatePerfFixture({ sessions: 25, turnsPerSession: 1, seed: 1, startDate: "2027-02-28" });
    expect(linesOf(late[24]!.content)[0]!.timestamp).toBe("2027-03-01T00:00:00.000Z");
  });

  it("accepts the first and last allowed dates", () => {
    expect(generatePerfFixture({ sessions: 1, turnsPerSession: 1, seed: 1, startDate: "2000-01-01" })).toHaveLength(1);
    expect(generatePerfFixture({ sessions: 1, turnsPerSession: 1, seed: 1, startDate: "2099-12-31" })).toHaveLength(1);
  });

  it.each(["1999-12-31", "2100-01-01", "2026-02-30", "2026-13-01", "2026-1-01", "20261010", "", "2026-10-10T00:00:00Z", "9999-12-31", "+010000-01-01"])(
    "rejects %j",
    (startDate) => {
      expect(() => generatePerfFixture({ sessions: 1, turnsPerSession: 1, seed: 1, startDate })).toThrowError(
        new RangeError("startDate must be a YYYY-MM-DD date from 2000-01-01 to 2099-12-31"),
      );
    },
  );

  it("rejects a non-string date", () => {
    expect(() => generatePerfFixture({ sessions: 1, turnsPerSession: 1, seed: 1, startDate: 20261010 as unknown as string })).toThrow(RangeError);
  });
});

describe("bounds", () => {
  const ok = { sessions: 1, turnsPerSession: 1, seed: 0 };
  const sessionsMessage = "sessions must be an integer from 1 to 20000";
  const turnsMessage = "turnsPerSession must be an integer from 1 to 500";
  const seedMessage = "seed must be an integer from 0 to 4294967295";

  it.each([0, -1, 20001, 1.5, 0.5, NaN, Infinity, -Infinity, 1e20, -1e20])("rejects sessions %s", (sessions) => {
    expect(() => generatePerfFixture({ ...ok, sessions })).toThrowError(new RangeError(sessionsMessage));
  });

  it.each([0, -1, 501, 2.5, NaN, Infinity, 1e20, -1e20])("rejects turnsPerSession %s", (turnsPerSession) => {
    expect(() => generatePerfFixture({ ...ok, turnsPerSession })).toThrowError(new RangeError(turnsMessage));
  });

  it.each([-1, 4294967296, 1.5, NaN, Infinity, -Infinity, 1e20, -1e20])("rejects seed %s", (seed) => {
    expect(() => generatePerfFixture({ ...ok, seed })).toThrowError(new RangeError(seedMessage));
  });

  it("throws a RangeError, not a generic Error", () => {
    expect(() => generatePerfFixture({ ...ok, sessions: 0 })).toThrow(RangeError);
  });

  it("rejects values that are not numbers", () => {
    expect(() => generatePerfFixture({ ...ok, sessions: "3" as unknown as number })).toThrow(RangeError);
    expect(() => generatePerfFixture({ ...ok, seed: null as unknown as number })).toThrow(RangeError);
  });

  it("checks sessions first, then turnsPerSession, then seed, then startDate", () => {
    expect(() => generatePerfFixture({ sessions: 0, turnsPerSession: 0, seed: -1, startDate: "x" })).toThrowError(new RangeError(sessionsMessage));
    expect(() => generatePerfFixture({ sessions: 1, turnsPerSession: 0, seed: -1, startDate: "x" })).toThrowError(new RangeError(turnsMessage));
    expect(() => generatePerfFixture({ sessions: 1, turnsPerSession: 1, seed: -1, startDate: "x" })).toThrowError(new RangeError(seedMessage));
  });

  it("checks ranges before doing any work: a huge session count fails at once", () => {
    const started = process.hrtime.bigint();
    expect(() => generatePerfFixture({ sessions: 1e20, turnsPerSession: 1e20, seed: 1 })).toThrow(RangeError);
    // 1000 ms, not 50: CI machines vary; the point is "no generation work", which takes seconds.
    expect(Number(process.hrtime.bigint() - started) / 1e6).toBeLessThan(1000);
  });

  it("accepts each lower and upper bound", () => {
    expect(generatePerfFixture({ sessions: 1, turnsPerSession: 1, seed: 0 })).toHaveLength(1);
    expect(generatePerfFixture({ sessions: 1, turnsPerSession: 500, seed: 4294967295 })).toHaveLength(1);
    expect(generatePerfFixture({ sessions: 1, turnsPerSession: 500, seed: 1 })[0]!.content.split("\n")).toHaveLength(500 * 4 + 1);
  });

  it("generates the largest session count with the last file named perf-20000", () => {
    const files = generatePerfFixture({ sessions: 20000, turnsPerSession: 1, seed: 4294967295, startDate: "2099-12-31" });
    expect(files).toHaveLength(20000);
    expect(files[19999]!.path).toBe("-home-perf-project-4/perf-20000.jsonl");
    expect(linesOf(files[19999]!.content)[3]!.timestamp).toBe("2102-04-13T07:00:12.000Z");
  });
});

describe("the real Claude Code provider reads the fixture", () => {
  it("lists sessions and reads turns, tool calls and known token usage", async () => {
    const sessions = 6;
    const turns = 4;
    const root = mkdtempSync(path.join(tmpdir(), "perf-fixture-accept-"));
    try {
      const files = generatePerfFixture({ sessions, turnsPerSession: turns, seed: 1 });
      for (const file of files) {
        const target = path.join(root, file.path);
        mkdirSync(path.dirname(target), { recursive: true });
        writeFileSync(target, file.content);
      }
      const provider = new ClaudeCodeLogProvider({ projectsDirPath: root });
      const listed = await provider.listSessions();
      expect(listed).toHaveLength(sessions);
      expect(listed.every((s) => s.turnCount === turns && s.usageDataAvailable === true)).toBe(true);

      const expected = { uncached: 0, cacheWrite: 0, cacheRead: 0 };
      for (const file of files) {
        for (const line of linesOf(file.content)) {
          if (line.type !== "assistant") continue;
          const [input, cacheWrite, cacheRead] = usageTuple(line);
          expected.uncached += input;
          expected.cacheWrite += cacheWrite;
          expected.cacheRead += cacheRead;
        }
      }
      const got = { uncached: 0, cacheWrite: 0, cacheRead: 0 };
      let toolCalls = 0;
      let detailTurns = 0;
      for (const summary of listed) {
        const detail = await provider.readSession(summary.id);
        expect(detail).not.toBeNull();
        detailTurns += detail!.turns.length;
        for (const turn of detail!.turns) {
          toolCalls += turn.toolCalls.length;
          const usage = turn.usage;
          if (!usage.uncachedInput.known || !usage.cacheWrite.known || !usage.cacheRead.known) {
            throw new Error("usage must be known");
          }
          got.uncached += usage.uncachedInput.value;
          got.cacheWrite += usage.cacheWrite.value;
          got.cacheRead += usage.cacheRead.value;
        }
      }
      expect(detailTurns).toBe(sessions * turns);
      expect(toolCalls).toBe(sessions * turns);
      expect(got).toEqual(expected);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
