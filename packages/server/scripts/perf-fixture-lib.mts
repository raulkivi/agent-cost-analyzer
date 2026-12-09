// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

export interface PerfFixtureOptions {
  sessions: number;
  turnsPerSession: number;
  seed: number;
  startDate?: string;
}

export interface PerfFixtureFile {
  path: string;
  content: string;
}

export const MAX_SESSIONS = 20000;
export const MAX_TURNS_PER_SESSION = 500;
export const MAX_SEED = 4294967295;
// Both models are priced from 2026-10-01 onward in the bundled price book, so the dashboard shows known costs.
export const DEFAULT_START_DATE = "2026-10-10";
export const MODELS: readonly string[] = ["claude-sonnet-5-5-20261001", "claude-opus-5-5-20261001"];

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Draws usage in (input, cacheRead, cacheWrite, output) order, which is not the JSON field order.
export function generatePerfFixture(options: PerfFixtureOptions): PerfFixtureFile[] {
  checkInteger(options.sessions, 1, MAX_SESSIONS, "sessions must be an integer from 1 to 20000");
  checkInteger(
    options.turnsPerSession,
    1,
    MAX_TURNS_PER_SESSION,
    "turnsPerSession must be an integer from 1 to 500",
  );
  checkInteger(
    options.seed,
    0,
    MAX_SEED,
    "seed must be an integer from 0 to 4294967295",
  );
  if (options.startDate !== undefined) {
    checkStartDate(options.startDate);
  }
  const startMs = Date.parse((options.startDate ?? DEFAULT_START_DATE) + "T00:00:00.000Z");
  const rng = mulberry32(options.seed);
  const files: PerfFixtureFile[] = [];
  for (let s = 0; s < options.sessions; s++) {
    const sessionId = "perf-" + String(s + 1).padStart(5, "0");
    const project = s % 5;
    const cwd = "/home/perf/project-" + project;
    const slug = "-home-perf-project-" + project;
    const sessionMs = startMs + s * 3600000;
    const lines: string[] = [];
    for (let t = 0; t < options.turnsPerSession; t++) {
      const turnMs = sessionMs + t * 60000;
      const model = MODELS[(s + t) % 2];
      const a = drawUsage(rng);
      const b = drawUsage(rng);
      const s1 = s + 1;
      const t1 = t + 1;
      lines.push(
        JSON.stringify({
          parentUuid: t === 0 ? null : `b${t - 1}`,
          isSidechain: false,
          cwd,
          sessionId,
          type: "user",
          message: {
            role: "user",
            content: [{ type: "text", text: `Perf prompt ${s1}-${t1}.` }],
          },
          uuid: `u${t}`,
          timestamp: iso(turnMs),
        }),
      );
      lines.push(
        JSON.stringify({
          parentUuid: `u${t}`,
          isSidechain: false,
          cwd,
          sessionId,
          type: "assistant",
          message: {
            model,
            id: `msg_${sessionId}_${t}a`,
            type: "message",
            role: "assistant",
            content: [
              {
                type: "tool_use",
                id: `toolu_${sessionId}_${t}`,
                name: "Bash",
                input: { command: `echo perf-${s1}-${t1}` },
              },
            ],
            usage: {
              input_tokens: a.input,
              cache_creation_input_tokens: a.cacheWrite,
              cache_read_input_tokens: a.cacheRead,
              output_tokens: a.output,
            },
          },
          uuid: `a${t}`,
          timestamp: iso(turnMs + 5000),
        }),
      );
      lines.push(
        JSON.stringify({
          parentUuid: `a${t}`,
          isSidechain: false,
          cwd,
          sessionId,
          type: "user",
          message: {
            role: "user",
            content: [
              {
                type: "tool_result",
                tool_use_id: `toolu_${sessionId}_${t}`,
                content: `perf-${s1}-${t1}`,
                is_error: false,
              },
            ],
          },
          uuid: `r${t}`,
          timestamp: iso(turnMs + 8000),
        }),
      );
      lines.push(
        JSON.stringify({
          parentUuid: `r${t}`,
          isSidechain: false,
          cwd,
          sessionId,
          type: "assistant",
          message: {
            model,
            id: `msg_${sessionId}_${t}b`,
            type: "message",
            role: "assistant",
            content: [{ type: "text", text: "Perf answer." }],
            usage: {
              input_tokens: b.input,
              cache_creation_input_tokens: b.cacheWrite,
              cache_read_input_tokens: b.cacheRead,
              output_tokens: b.output,
            },
          },
          uuid: `b${t}`,
          timestamp: iso(turnMs + 12000),
        }),
      );
    }
    files.push({ path: `${slug}/${sessionId}.jsonl`, content: lines.join("\n") + "\n" });
  }
  return files;
}

function checkInteger(value: unknown, min: number, max: number, message: string): void {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(message);
  }
}

function checkStartDate(value: unknown): void {
  const message = "startDate must be a YYYY-MM-DD date from 2000-01-01 to 2099-12-31";
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value < "2000-01-01" ||
    value > "2099-12-31"
  ) {
    throw new RangeError(message);
  }
  const ms = Date.parse(value + "T00:00:00.000Z");
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== value) {
    throw new RangeError(message);
  }
}

function drawUsage(
  rng: () => number,
): { input: number; cacheRead: number; cacheWrite: number; output: number } {
  return {
    input: 1 + Math.floor(rng() * 20),
    cacheRead: Math.floor(rng() * 100000),
    cacheWrite: Math.floor(rng() * 5000),
    output: 1 + Math.floor(rng() * 800),
  };
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}