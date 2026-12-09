// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";
import {
  DEFAULT_START_DATE,
  MAX_SEED,
  MAX_SESSIONS,
  MAX_TURNS_PER_SESSION,
  MODELS,
  generatePerfFixture,
  mulberry32,
  type PerfFixtureFile,
} from "./perf-fixture-lib.mjs";

const SONNET = "claude-sonnet-5-5-20261001";
const OPUS = "claude-opus-5-5-20261001";

interface Line {
  parentUuid: string | null;
  isSidechain: boolean;
  cwd: string;
  sessionId: string;
  type: string;
  message: {
    model?: string;
    id?: string;
    role: string;
    content: Array<Record<string, unknown>>;
    usage?: {
      input_tokens: number;
      cache_creation_input_tokens: number;
      cache_read_input_tokens: number;
      output_tokens: number;
    };
  };
  uuid: string;
  timestamp: string;
}

function lines(file: PerfFixtureFile): Line[] {
  return file.content.split("\n").slice(0, -1).map((raw) => JSON.parse(raw) as Line);
}

function assistantTuples(file: PerfFixtureFile): number[][] {
  return lines(file)
    .filter((line) => line.type === "assistant")
    .map((line) => {
      const usage = line.message.usage;
      if (usage === undefined) {
        throw new Error("assistant line without usage");
      }
      return [
        usage.input_tokens,
        usage.cache_creation_input_tokens,
        usage.cache_read_input_tokens,
        usage.output_tokens,
      ];
    });
}

describe("mulberry32", () => {
  it("produces the known values per seed", () => {
    const draws = (seed: number, count: number): number[] => {
      const rng = mulberry32(seed);
      const out: number[] = [];
      for (let i = 0; i < count; i++) {
        out.push(rng());
      }
      return out;
    };
    expect(draws(1, 3)).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
    expect(draws(0, 2)).toEqual([0.26642920868471265, 0.0003297457005828619]);
    expect(draws(4294967295, 2)).toEqual([0.8964226141106337, 0.189478256739676]);
    expect(draws(42, 4)).toEqual([
      0.6011037519201636,
      0.44829055899754167,
      0.8524657934904099,
      0.6697340414393693,
    ]);
  });

  it("keeps 1000 draws in [0, 1) and repeats the same sequence for the same seed", () => {
    const rng = mulberry32(99);
    const values: number[] = [];
    for (let i = 0; i < 1000; i++) {
      const value = rng();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      values.push(value);
    }
    const again = mulberry32(99);
    for (const value of values) {
      expect(again()).toBe(value);
    }
  });
});

describe("golden output", () => {
  it("returns the exact golden file for { sessions: 1, turnsPerSession: 1, seed: 1 }", () => {
    const files = generatePerfFixture({ sessions: 1, turnsPerSession: 1, seed: 1 });
    expect(files).toHaveLength(1);
    expect(files[0]?.path).toBe("-home-perf-project-0/perf-00001.jsonl");
    expect(files[0]?.content).toBe(
      `{"parentUuid":null,"isSidechain":false,"cwd":"/home/perf/project-0","sessionId":"perf-00001","type":"user","message":{"role":"user","content":[{"type":"text","text":"Perf prompt 1-1."}]},"uuid":"u0","timestamp":"2026-10-10T00:00:00.000Z"}
{"parentUuid":"u0","isSidechain":false,"cwd":"/home/perf/project-0","sessionId":"perf-00001","type":"assistant","message":{"model":"claude-sonnet-5-5-20261001","id":"msg_perf-00001_0a","type":"message","role":"assistant","content":[{"type":"tool_use","id":"toolu_perf-00001_0","name":"Bash","input":{"command":"echo perf-1-1"}}],"usage":{"input_tokens":13,"cache_creation_input_tokens":2637,"cache_read_input_tokens":273,"output_tokens":785}},"uuid":"a0","timestamp":"2026-10-10T00:00:05.000Z"}
{"parentUuid":"a0","isSidechain":false,"cwd":"/home/perf/project-0","sessionId":"perf-00001","type":"user","message":{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_perf-00001_0","content":"perf-1-1","is_error":false}]},"uuid":"r0","timestamp":"2026-10-10T00:00:08.000Z"}
{"parentUuid":"r0","isSidechain":false,"cwd":"/home/perf/project-0","sessionId":"perf-00001","type":"assistant","message":{"model":"claude-sonnet-5-5-20261001","id":"msg_perf-00001_0b","type":"message","role":"assistant","content":[{"type":"text","text":"Perf answer."}],"usage":{"input_tokens":20,"cache_creation_input_tokens":3064,"cache_read_input_tokens":28110,"output_tokens":577}},"uuid":"b0","timestamp":"2026-10-10T00:00:12.000Z"}
`,
    );
  });

  it("produces the golden usage, models and timestamps for { sessions: 2, turnsPerSession: 2, seed: 42 }", () => {
    const files = generatePerfFixture({ sessions: 2, turnsPerSession: 2, seed: 42 });
    expect(files.map((file) => file.path)).toEqual([
      "-home-perf-project-0/perf-00001.jsonl",
      "-home-perf-project-1/perf-00002.jsonl",
    ]);
    expect(assistantTuples(files[0] as PerfFixtureFile)).toEqual([
      [13, 4262, 44829, 536],
      [4, 1366, 52659, 500],
      [18, 1249, 47231, 706],
      [15, 986, 30700, 401],
    ]);
    expect(assistantTuples(files[1] as PerfFixtureFile)).toEqual([
      [14, 19, 61062, 377],
      [17, 2961, 5120, 26],
      [6, 928, 6178, 627],
      [11, 865, 2712, 675],
    ]);
    expect(lines(files[0] as PerfFixtureFile).filter((line) => line.type === "assistant").map((line) => line.message.model)).toEqual([
      SONNET,
      SONNET,
      OPUS,
      OPUS,
    ]);
    expect(lines(files[1] as PerfFixtureFile).filter((line) => line.type === "assistant").map((line) => line.message.model)).toEqual([
      OPUS,
      OPUS,
      SONNET,
      SONNET,
    ]);
    expect(lines(files[0] as PerfFixtureFile).map((line) => line.timestamp)).toEqual([
      "2026-10-10T00:00:00.000Z",
      "2026-10-10T00:00:05.000Z",
      "2026-10-10T00:00:08.000Z",
      "2026-10-10T00:00:12.000Z",
      "2026-10-10T00:01:00.000Z",
      "2026-10-10T00:01:05.000Z",
      "2026-10-10T00:01:08.000Z",
      "2026-10-10T00:01:12.000Z",
    ]);
    expect(lines(files[1] as PerfFixtureFile)[0]?.timestamp).toBe("2026-10-10T01:00:00.000Z");
  });

  it("draws in list order, not JSON field order", () => {
    const files = generatePerfFixture({ sessions: 1, turnsPerSession: 1, seed: 1 });
    const first = lines(files[0] as PerfFixtureFile).find((line) => line.type === "assistant");
    expect(first?.message.usage?.input_tokens).toBe(13);
    expect(first?.message.usage?.cache_read_input_tokens).toBe(273);
    expect(first?.message.usage?.cache_creation_input_tokens).toBe(2637);
  });

  it("continues the same rng stream across sessions without reseeding", () => {
    const files = generatePerfFixture({ sessions: 2, turnsPerSession: 2, seed: 42 });
    expect(assistantTuples(files[1] as PerfFixtureFile)[0]).toEqual([14, 19, 61062, 377]);
  });

  it("orders files by session index, not by path", () => {
    const files = generatePerfFixture({ sessions: 12, turnsPerSession: 3, seed: 5 });
    expect(files[5]?.path).toBe("-home-perf-project-0/perf-00006.jsonl");
    expect(files[10]?.path).toBe("-home-perf-project-0/perf-00011.jsonl");
    expect(files.map((file) => file.path.split("/")[1])).toEqual(
      Array.from({ length: 12 }, (_, i) => `perf-${String(i + 1).padStart(5, "0")}.jsonl`),
    );
  });
});

describe("structure", () => {
  it("uses relative paths and ends each content with exactly one newline", () => {
    const files = generatePerfFixture({ sessions: 12, turnsPerSession: 3, seed: 5 });
    expect(files).toHaveLength(12);
    for (const file of files) {
      expect(file.path.startsWith("/")).toBe(false);
      expect(file.path.includes("\\")).toBe(false);
      expect(file.content.endsWith("\n")).toBe(true);
      expect(file.content.endsWith("\n\n")).toBe(false);
      expect(file.content.split("\n")).toHaveLength(3 * 4 + 1);
    }
  });

  it("distributes files across project folders by session index modulo 5", () => {
    const files = generatePerfFixture({ sessions: 12, turnsPerSession: 3, seed: 5 });
    for (let i = 0; i < files.length; i++) {
      expect(files[i]?.path).toBe(
        `-home-perf-project-${i % 5}/perf-${String(i + 1).padStart(5, "0")}.jsonl`,
      );
    }
    const six = generatePerfFixture({ sessions: 6, turnsPerSession: 1, seed: 0 });
    expect(six[5]?.path.startsWith("-home-perf-project-0/")).toBe(true);
  });

  it("chains parentUuid and stamps every line with the session id and cwd", () => {
    const files = generatePerfFixture({ sessions: 12, turnsPerSession: 3, seed: 5 });
    for (let i = 0; i < files.length; i++) {
      const file = files[i] as PerfFixtureFile;
      const sessionId = file.path.split("/")[1]?.replace(".jsonl", "") as string;
      const cwd = `/home/perf/project-${i % 5}`;
      const parsed = lines(file);
      expect(parsed[0]?.parentUuid).toBeNull();
      for (let j = 0; j < parsed.length; j++) {
        const line = parsed[j] as Line;
        expect(line.parentUuid).toBe(j === 0 ? null : parsed[j - 1]?.uuid);
        expect(line.sessionId).toBe(sessionId);
        expect(line.cwd).toBe(cwd);
      }
    }
  });

  it("starts each session one hour after the default start date", () => {
    const files = generatePerfFixture({ sessions: 12, turnsPerSession: 3, seed: 5 });
    expect(lines(files[0] as PerfFixtureFile)[0]?.timestamp).toBe("2026-10-10T00:00:00.000Z");
    expect(lines(files[11] as PerfFixtureFile)[0]?.timestamp).toBe("2026-10-10T11:00:00.000Z");
    const firstLines = [0, 4, 8].map((index) => lines(files[0] as PerfFixtureFile)[index]?.timestamp);
    expect(firstLines).toEqual([
      "2026-10-10T00:00:00.000Z",
      "2026-10-10T00:01:00.000Z",
      "2026-10-10T00:02:00.000Z",
    ]);
  });

  it("alternates models by (session + turn) parity", () => {
    const files = generatePerfFixture({ sessions: 12, turnsPerSession: 3, seed: 5 });
    expect(
      lines(files[1] as PerfFixtureFile)
        .filter((line) => line.type === "assistant")
        .map((line) => line.message.model),
    ).toEqual([OPUS, OPUS, SONNET, SONNET, OPUS, OPUS]);
  });

  it("keeps every assistant usage figure within range", () => {
    const files = generatePerfFixture({ sessions: 12, turnsPerSession: 3, seed: 5 });
    for (const file of files) {
      for (const tuple of assistantTuples(file)) {
        expect(tuple[0] as number).toBeGreaterThanOrEqual(1);
        expect(tuple[0] as number).toBeLessThanOrEqual(20);
        expect(tuple[1] as number).toBeGreaterThanOrEqual(0);
        expect(tuple[1] as number).toBeLessThanOrEqual(4999);
        expect(tuple[2] as number).toBeGreaterThanOrEqual(0);
        expect(tuple[2] as number).toBeLessThanOrEqual(99999);
        expect(tuple[3] as number).toBeGreaterThanOrEqual(1);
        expect(tuple[3] as number).toBeLessThanOrEqual(800);
      }
    }
  });

  it("writes one tool call and one tool result per turn", () => {
    const files = generatePerfFixture({ sessions: 12, turnsPerSession: 3, seed: 5 });
    let toolUses = 0;
    let toolResults = 0;
    for (const file of files) {
      toolUses += file.content.match(/"type":"tool_use"/g)?.length ?? 0;
      toolResults += file.content.match(/"type":"tool_result"/g)?.length ?? 0;
    }
    expect(toolUses).toBe(12 * 3);
    expect(toolResults).toBe(12 * 3);
  });
});

describe("determinism", () => {
  it("returns equal results for equal options", () => {
    expect(generatePerfFixture({ sessions: 7, turnsPerSession: 5, seed: 123 })).toEqual(
      generatePerfFixture({ sessions: 7, turnsPerSession: 5, seed: 123 }),
    );
  });

  it("changes content with the seed but keeps the paths", () => {
    const one = generatePerfFixture({ sessions: 3, turnsPerSession: 2, seed: 1 });
    const two = generatePerfFixture({ sessions: 3, turnsPerSession: 2, seed: 2 });
    expect(two.map((file) => file.path)).toEqual(one.map((file) => file.path));
    expect(two[0]?.content).not.toBe(one[0]?.content);
  });

  it("is prefix-stable: generating more sessions does not change earlier files", () => {
    const few = generatePerfFixture({ sessions: 3, turnsPerSession: 2, seed: 8 });
    const many = generatePerfFixture({ sessions: 9, turnsPerSession: 2, seed: 8 });
    expect(many.slice(0, 3)).toEqual(few);
  });

  it("never uses Math.random or Date.now", () => {
    const realRandom = Math.random;
    const realNow = Date.now;
    try {
      Math.random = () => {
        throw new Error("Math.random must not be used");
      };
      Date.now = () => {
        throw new Error("Date.now must not be used");
      };
      const files = generatePerfFixture({ sessions: 2, turnsPerSession: 2, seed: 3 });
      expect(files).toHaveLength(2);
    } finally {
      Math.random = realRandom;
      Date.now = realNow;
    }
  });
});

describe("startDate", () => {
  const startDateError = "startDate must be a YYYY-MM-DD date from 2000-01-01 to 2099-12-31";

  it("shifts the whole fixture to the given date", () => {
    const files = generatePerfFixture({
      sessions: 1,
      turnsPerSession: 1,
      seed: 1,
      startDate: "2027-02-27",
    });
    expect(lines(files[0] as PerfFixtureFile)[0]?.timestamp).toBe("2027-02-27T00:00:00.000Z");
  });

  it("carries the hour and day offsets across month ends", () => {
    const two = generatePerfFixture({
      sessions: 2,
      turnsPerSession: 1,
      seed: 1,
      startDate: "2027-02-28",
    });
    expect(lines(two[1] as PerfFixtureFile)[0]?.timestamp).toBe("2027-02-28T01:00:00.000Z");
    const twentyFive = generatePerfFixture({
      sessions: 25,
      turnsPerSession: 1,
      seed: 1,
      startDate: "2027-02-28",
    });
    expect(lines(twentyFive[24] as PerfFixtureFile)[0]?.timestamp).toBe("2027-03-01T00:00:00.000Z");
  });

  it("accepts the boundary dates", () => {
    for (const startDate of ["2000-01-01", "2099-12-31"]) {
      const files = generatePerfFixture({ sessions: 1, turnsPerSession: 1, seed: 0, startDate });
      expect(files).toHaveLength(1);
    }
  });

  it("rejects out-of-range, impossible and malformed dates", () => {
    for (const startDate of [
      "1999-12-31",
      "2100-01-01",
      "2026-02-30",
      "2026-13-01",
      "2026-1-01",
      "20261010",
      "",
      "2026-10-10T00:00:00Z",
      "9999-12-31",
      "+010000-01-01",
    ]) {
      expect(() =>
        generatePerfFixture({ sessions: 1, turnsPerSession: 1, seed: 0, startDate }),
      ).toThrow(startDateError);
    }
    expect(() =>
      generatePerfFixture({
        sessions: 1,
        turnsPerSession: 1,
        seed: 0,
        startDate: 20261010 as unknown as string,
      }),
    ).toThrow(RangeError);
  });
});

describe("bounds", () => {
  const ok = { sessions: 1, turnsPerSession: 1, seed: 0 };
  const reject = (
    options: Partial<typeof ok>,
    message: string,
  ): void => {
    expect(() =>
      generatePerfFixture({ ...ok, ...options }),
    ).toThrow(message);
    expect(() =>
      generatePerfFixture({ ...ok, ...options }),
    ).toThrow(RangeError);
  };

  it("bounds sessions from 1 to 20000", () => {
    const message = "sessions must be an integer from 1 to 20000";
    for (const sessions of [0, -1, 20001, 1.5, 0.5, NaN, Infinity, -Infinity, 1e20, -1e20]) {
      reject({ sessions }, message);
    }
    expect(generatePerfFixture({ ...ok, sessions: 1 })).toHaveLength(1);
    expect(generatePerfFixture({ ...ok, sessions: 20000 })).toHaveLength(20000);
  });

  it("bounds turnsPerSession from 1 to 500", () => {
    const message = "turnsPerSession must be an integer from 1 to 500";
    for (const turnsPerSession of [0, -1, 501, 2.5, NaN, Infinity, 1e20, -1e20]) {
      reject({ turnsPerSession }, message);
    }
    expect(generatePerfFixture({ ...ok, turnsPerSession: 1 })).toHaveLength(1);
    expect(generatePerfFixture({ ...ok, turnsPerSession: 500 })).toHaveLength(1);
  });

  it("bounds seed from 0 to 4294967295", () => {
    const message = "seed must be an integer from 0 to 4294967295";
    for (const seed of [-1, 4294967296, 1.5, NaN, Infinity, -Infinity, 1e20, -1e20]) {
      reject({ seed }, message);
    }
    expect(generatePerfFixture({ ...ok, seed: 0 })).toHaveLength(1);
    expect(generatePerfFixture({ ...ok, seed: 4294967295 })).toHaveLength(1);
  });

  it("rejects non-number inputs for the numeric options", () => {
    reject({ sessions: "3" as unknown as number }, "sessions must be an integer from 1 to 20000");
    reject({ seed: null as unknown as number }, "seed must be an integer from 0 to 4294967295");
  });

  it("checks the options in order: sessions, turnsPerSession, seed, startDate", () => {
    expect(() =>
      generatePerfFixture({ sessions: 0, turnsPerSession: 0, seed: -1, startDate: "x" }),
    ).toThrow("sessions must be an integer from 1 to 20000");
    expect(() =>
      generatePerfFixture({ sessions: 1, turnsPerSession: 0, seed: -1, startDate: "x" }),
    ).toThrow("turnsPerSession must be an integer from 1 to 500");
    expect(() =>
      generatePerfFixture({ sessions: 1, turnsPerSession: 1, seed: -1, startDate: "x" }),
    ).toThrow("seed must be an integer from 0 to 4294967295");
  });

  it("fails the range check immediately for oversized inputs", () => {
    const start = Date.now();
    expect(() =>
      generatePerfFixture({ sessions: 1e20, turnsPerSession: 1e20, seed: 1 }),
    ).toThrow(RangeError);
    expect(Date.now() - start).toBeLessThan(50);
  });

  it("handles the maximum fixture size", () => {
    const files = generatePerfFixture({
      sessions: 20000,
      turnsPerSession: 1,
      seed: 4294967295,
      startDate: "2099-12-31",
    });
    expect(files).toHaveLength(20000);
    expect(files[19999]?.path).toBe("-home-perf-project-4/perf-20000.jsonl");
    expect(lines(files[19999] as PerfFixtureFile)[3]?.timestamp).toBe("2102-04-13T07:00:12.000Z");
  });

  it("emits four lines per turn for the maximum turn count", () => {
    const files = generatePerfFixture({ sessions: 1, turnsPerSession: 500, seed: 1 });
    expect(files[0]?.content.split("\n")).toHaveLength(500 * 4 + 1);
  });
});

describe("constants", () => {
  it("exposes the documented constants", () => {
    expect(MAX_SESSIONS).toBe(20000);
    expect(MAX_TURNS_PER_SESSION).toBe(500);
    expect(MAX_SEED).toBe(4294967295);
    expect(DEFAULT_START_DATE).toBe("2026-10-10");
    expect(MODELS).toEqual([SONNET, OPUS]);
  });
});