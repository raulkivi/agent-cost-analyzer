// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createStandaloneApiService } from "../src/composition/create-standalone-api-service.js";
import { DEFAULT_SETTLE_WINDOW_MS } from "../src/data-sources/log-providers/session-cache/file-stamp.js";
import type { ApiService } from "../src/services/api/api-service.js";
import {
  generatePerfFixture,
  MAX_SEED,
  MAX_SESSIONS,
  MAX_TURNS_PER_SESSION,
  type PerfFixtureFile,
} from "./perf-fixture-lib.mjs";

// Ledger v2 phase 0.3a: times the server calls behind the Sessions list and
// the dashboard over a generated fixture. It records numbers; it enforces
// nothing until budgets are passed to evaluateBudgets; the numbers live in
// perf-budgets.mts (phase 0.3b).
//
// Cold and warm (task 6.2b, session-cache.md §8): the Claude Code provider
// caches parsed sessions per service. The cold series builds a new service
// before each attempt, outside the timed span, so every attempt is a first
// call. The warm series repeats each call on one service after one untimed
// call, as a second page load does. The fixture is left to settle for the
// cache's settle window first, or the cache would keep nothing.

export const MIN_ATTEMPTS = 1;
export const MAX_ATTEMPTS = 20;
export const MAX_SIZES = 10;
// A budget above one hour is a typo, not a budget.
export const MAX_BUDGET_MS = 3_600_000;
export const DEFAULT_SIZES: readonly FixtureSize[] = [
  { sessions: 200, turnsPerSession: 20 },
  { sessions: 2000, turnsPerSession: 20 },
];
export const DEFAULT_ATTEMPTS = 3;
export const DEFAULT_SEED = 1;
// The cache keeps a file only once its newest time is this old (file-stamp.ts).
export const DEFAULT_SETTLE_MS = DEFAULT_SETTLE_WINDOW_MS + 100;
export const MAX_SETTLE_MS = 60_000;
// Dashboard queries cap sessions per provider at 500 (audit-query-service.ts).
const DASHBOARD_SESSION_LIMIT = 500;
// Fixed "now" and range so results do not depend on the clock: the generator
// starts on 2026-10-10 and adds one hour per session.
const FIXED_NOW = new Date("2027-12-31T00:00:00Z");
const COST_SINCE = "2026-10-01";
const COST_UNTIL = "2027-12-31";

export interface FixtureSize {
  sessions: number;
  turnsPerSession: number;
}

export interface Measurement {
  name: string;
  attemptsMs: number[];
  bestMs: number;
  medianMs: number;
}

export interface CallCounts {
  sessionsListed: number;
  turnsInDetail: number;
  insightsSessions: number;
  costSeriesTurns: number;
}

export interface SizeResult extends FixtureSize {
  counts: CallCounts;
  calls: Measurement[];
}

function assertIntegerInRange(value: unknown, min: number, max: number, label: string): asserts value is number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${label} must be an integer from ${min} to ${max}`);
  }
}

function assertSizes(sizes: readonly FixtureSize[]): void {
  assertIntegerInRange(sizes.length, 1, MAX_SIZES, "sizes count");
  for (const size of sizes) {
    assertIntegerInRange(size.sessions, 1, MAX_SESSIONS, "sessions");
    assertIntegerInRange(size.turnsPerSession, 1, MAX_TURNS_PER_SESSION, "turnsPerSession");
  }
}

// The only filesystem writer: puts generator output under `dir`.
export function writeFixture(files: readonly PerfFixtureFile[], dir: string): void {
  const root = path.resolve(dir);
  for (const file of files) {
    const target = path.resolve(root, file.path);
    if (!target.startsWith(root + path.sep)) throw new RangeError(`fixture path escapes the directory: ${file.path}`);
  }
  for (const file of files) {
    const target = path.resolve(root, file.path);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, file.content);
  }
}

function median(sorted: readonly number[]): number {
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] as number;
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] as number) + upper) / 2;
}

export interface MeasureOptions {
  attempts: number;
  now?: () => number;
  /** Runs before each attempt, outside the timed span. */
  prepare?: () => Promise<unknown>;
}

export async function measure(name: string, run: () => Promise<unknown>, options: MeasureOptions): Promise<Measurement> {
  assertIntegerInRange(options.attempts, MIN_ATTEMPTS, MAX_ATTEMPTS, "attempts");
  const now = options.now ?? (() => performance.now());
  const attemptsMs: number[] = [];
  for (let attempt = 0; attempt < options.attempts; attempt += 1) {
    if (options.prepare !== undefined) await options.prepare();
    const started = now();
    await run();
    attemptsMs.push(now() - started);
  }
  const sorted = [...attemptsMs].sort((a, b) => a - b);
  return { name, attemptsMs, bestMs: sorted[0] as number, medianMs: median(sorted) };
}

export interface BaselineOptions {
  dir: string;
  sizes: readonly FixtureSize[];
  attempts: number;
  seed: number;
  now?: () => number;
  /** Wait after writing the fixture; tests pass 0. */
  settleMs?: number;
}

const COLD_CALLS = ["session-list", "session-detail", "dashboard-insights", "dashboard-cost-series"] as const;
// The plain names are the cold series, as before the cache, so earlier CI
// figures and the guard keys keep their meaning.
export const CALL_NAMES = [...COLD_CALLS, ...COLD_CALLS.map((name) => `${name}-warm` as const)] as const;

type Call = (api: ApiService) => Promise<void>;

async function runSize(size: FixtureSize, options: BaselineOptions): Promise<SizeResult> {
  const home = path.join(options.dir, `${size.sessions}x${size.turnsPerSession}`);
  const projects = path.join(home, "projects");
  writeFixture(generatePerfFixture({ ...size, seed: options.seed }), projects);
  await delay(options.settleMs ?? DEFAULT_SETTLE_MS);
  // Other providers are switched off with null/empty paths so only the
  // generated folder is read. The session cache follows the environment, so
  // AGENT_COST_ANALYZER_SESSION_CACHE=off times the calls without it.
  const newApi = async (): Promise<ApiService> => {
    const api = createStandaloneApiService({
      sessionStoreDbPath: path.join(home, "missing.db"),
      debugLogsDirPaths: [],
      vscodeSettingsPath: null,
      agentTracesDbPath: null,
      agentHostUserDataDir: null,
      appSettingsDir: path.join(home, "settings"),
      mitmproxyCapturesDirPath: null,
      piAgentSessionsDirPath: null,
      systemPromptLogPath: null,
      claudeCodeProjectsDirPath: projects,
      now: () => FIXED_NOW,
    });
    await api.setActiveLogProvider("claude-code");
    return api;
  };

  const counts: CallCounts = { sessionsListed: 0, turnsInDetail: 0, insightsSessions: 0, costSeriesTurns: 0 };
  // From a service of its own, so no timed service has seen a listing.
  const firstSessionId = (await (await newApi()).listSessions())[0]?.id ?? "";
  // Limits are strings: getInsights takes the HTTP query shape and ignores a number.
  const limit = String(DASHBOARD_SESSION_LIMIT);
  const calls: [(typeof COLD_CALLS)[number], Call][] = [
    [
      "session-list",
      async (api) => {
        counts.sessionsListed = (await api.listSessions()).length;
      },
    ],
    [
      "session-detail",
      async (api) => {
        counts.turnsInDetail = (await api.getSession(firstSessionId)).turns.length;
      },
    ],
    [
      "dashboard-insights",
      async (api) => {
        counts.insightsSessions = (await api.getInsights({ limit })).sessions.length;
      },
    ],
    [
      "dashboard-cost-series",
      async (api) => {
        counts.costSeriesTurns = (await api.getCostTimeSeries({ since: COST_SINCE, until: COST_UNTIL, bucket: "week", limit })).turns;
      },
    ],
  ];

  const results: Measurement[] = [];
  let coldApi: ApiService | undefined;
  const cold: MeasureOptions = {
    attempts: options.attempts,
    now: options.now,
    prepare: async () => {
      coldApi = await newApi();
    },
  };
  for (const [name, call] of calls) {
    results.push(await measure(name, () => call(coldApi as ApiService), cold));
  }
  const warmApi = await newApi();
  for (const [name, call] of calls) {
    await call(warmApi);
    results.push(await measure(`${name}-warm`, () => call(warmApi), { attempts: options.attempts, now: options.now }));
  }
  return { ...size, counts, calls: results };
}

export async function runBaseline(options: BaselineOptions): Promise<SizeResult[]> {
  assertSizes(options.sizes);
  assertIntegerInRange(options.attempts, MIN_ATTEMPTS, MAX_ATTEMPTS, "attempts");
  assertIntegerInRange(options.seed, 0, MAX_SEED, "seed");
  if (options.settleMs !== undefined) assertIntegerInRange(options.settleMs, 0, MAX_SETTLE_MS, "settleMs");
  const results: SizeResult[] = [];
  // One size at a time: two large fixtures on disk at once add nothing.
  for (const size of options.sizes) results.push(await runSize(size, options));
  return results;
}

const sizeLabel = (size: FixtureSize): string => `${size.sessions}x${size.turnsPerSession}`;

export function formatReport(results: readonly SizeResult[]): string {
  const lines = ["| Size (sessions x turns) | Call | Best ms | Median ms | Attempts |", "| --- | --- | ---: | ---: | ---: |"];
  for (const size of results) {
    for (const call of size.calls) {
      lines.push(`| ${sizeLabel(size)} | ${call.name} | ${call.bestMs.toFixed(1)} | ${call.medianMs.toFixed(1)} | ${call.attemptsMs.length} |`);
    }
  }
  return `${lines.join("\n")}\n`;
}

export interface JsonMeta {
  node: string;
  generatedAt?: string;
}

export interface BaselineJson {
  generatedAt?: string;
  node: string;
  sizes: Array<
    FixtureSize & {
      counts: CallCounts;
      calls: Array<{ name: string; bestMs: number; medianMs: number; attemptsMs: number[] }>;
    }
  >;
}

// The timestamp and Node version are passed in so this stays pure.
export function toJson(results: readonly SizeResult[], meta: JsonMeta): BaselineJson {
  return {
    ...(meta.generatedAt === undefined ? {} : { generatedAt: meta.generatedAt }),
    node: meta.node,
    sizes: results.map((size) => ({
      sessions: size.sessions,
      turnsPerSession: size.turnsPerSession,
      counts: size.counts,
      calls: size.calls.map(({ name, bestMs, medianMs, attemptsMs }) => ({ name, bestMs, medianMs, attemptsMs })),
    })),
  };
}

// Keys are `<sessions>x<turns>:<call>`, for example "2000x20:session-list".
export type PerfBudgets = Readonly<Record<string, number>>;

export interface PerfBudgetResult {
  key: string;
  budgetMs: number;
  // The best attempt, or null when the call was not measured.
  actualMs: number | null;
  withinBudget: boolean;
}

export interface PerfBudgetReport {
  ok: boolean;
  results: PerfBudgetResult[];
}

const BUDGET_KEY_PATTERN = /^\d{1,6}x\d{1,6}:(.+)$/;

// Judges the best attempt against each budget. A budget with no measurement
// fails: an unmeasured budget is never reported as met. Met means strictly
// under the limit, the rule the extension's performance-budgets.ts uses too.
export function evaluateBudgets(results: readonly SizeResult[], budgets: PerfBudgets): PerfBudgetReport {
  const entries = Object.entries(budgets);
  for (const [key, budgetMs] of entries) {
    const call = BUDGET_KEY_PATTERN.exec(key)?.[1];
    // A renamed call must not leave a budget silently unmeasured.
    if (call === undefined || !(CALL_NAMES as readonly string[]).includes(call)) {
      throw new RangeError(`budget key "${key}" must look like 2000x20:<call> with a call from ${CALL_NAMES.join(", ")}`);
    }
    if (typeof budgetMs !== "number" || !Number.isFinite(budgetMs) || budgetMs <= 0 || budgetMs > MAX_BUDGET_MS) {
      throw new RangeError(`budget ${key} must be a number above 0 and at most ${MAX_BUDGET_MS} ms`);
    }
  }
  const measured = new Map<string, number>();
  for (const size of results) for (const call of size.calls) measured.set(`${sizeLabel(size)}:${call.name}`, call.bestMs);
  const budgetResults = entries.map(([key, budgetMs]): PerfBudgetResult => {
    const actualMs = measured.get(key) ?? null;
    return { key, budgetMs, actualMs, withinBudget: actualMs !== null && actualMs < budgetMs };
  });
  return { ok: budgetResults.every((result) => result.withinBudget), results: budgetResults };
}

export interface PerfBudgetSets {
  guard: PerfBudgets;
  /** Owner decision 1 "meanwhile": the phase 6 targets, on repeat calls. */
  targets: PerfBudgets;
  /** The same limits on first calls, reported only. */
  coldTargets: PerfBudgets;
}

export interface PerfBudgetSetReports {
  guard: PerfBudgetReport;
  targets: PerfBudgetReport;
  coldTargets: PerfBudgetReport;
}

export function evaluateBudgetSets(results: readonly SizeResult[], sets: PerfBudgetSets): PerfBudgetSetReports {
  return {
    guard: evaluateBudgets(results, sets.guard),
    targets: evaluateBudgets(results, sets.targets),
    coldTargets: evaluateBudgets(results, sets.coldTargets),
  };
}

export function unmeasuredKeys(report: PerfBudgetReport): string[] {
  return report.results.filter((entry) => entry.actualMs === null).map((entry) => entry.key);
}

export type Verdict = "ok" | "regressed" | "target missed" | "missed (first call, not enforced)";

export interface CallJudgement {
  size: string;
  /** The cold call's name; its warm repeat is `${call}-warm`. */
  call: string;
  coldMs: number | null;
  warmMs: number | null;
  coldGuardMs: number | null;
  warmGuardMs: number | null;
  /** The repeat-call target, which is also the first-call limit reported. */
  targetMs: number | null;
  verdict: Verdict;
}

const WARM_SUFFIX = "-warm";
const splitKey = (key: string): { size: string; call: string } => {
  const separator = key.indexOf(":");
  return { size: key.slice(0, separator), call: key.slice(separator + 1) };
};

// Owner decision 2026-12-10: targets are enforced on repeat (warm) calls,
// which the session cache serves, and only reported on first (cold) calls.
// The guard applies to both series. Pure: it only reads the measurements.
// Order of precedence: regressed, target missed, a cold miss, ok.
export function judgeCalls(results: readonly SizeResult[], sets: PerfBudgetSets): CallJudgement[] {
  const reports = evaluateBudgetSets(results, sets);
  const find = (report: PerfBudgetReport, key: string): PerfBudgetResult | undefined => report.results.find((entry) => entry.key === key);
  const order: string[] = [];
  for (const report of [reports.guard, reports.targets, reports.coldTargets]) {
    for (const entry of report.results) {
      const { size, call } = splitKey(entry.key);
      const id = `${size}:${call.endsWith(WARM_SUFFIX) ? call.slice(0, -WARM_SUFFIX.length) : call}`;
      if (!order.includes(id)) order.push(id);
    }
  }
  return order.map((id): CallJudgement => {
    const { size, call } = splitKey(id);
    const warmKey = `${id}${WARM_SUFFIX}`;
    const coldGuard = find(reports.guard, id);
    const warmGuard = find(reports.guard, warmKey);
    const target = find(reports.targets, warmKey);
    const coldTarget = find(reports.coldTargets, id);
    const measuredMs = (key: string): number | null => {
      for (const report of [reports.guard, reports.targets, reports.coldTargets]) {
        const entry = find(report, key);
        if (entry !== undefined) return entry.actualMs;
      }
      return null;
    };
    let verdict: Verdict = "ok";
    if (coldGuard?.withinBudget === false || warmGuard?.withinBudget === false) verdict = "regressed";
    else if (target?.withinBudget === false) verdict = "target missed";
    else if (coldTarget?.withinBudget === false) verdict = "missed (first call, not enforced)";
    return {
      size,
      call,
      coldMs: measuredMs(id),
      warmMs: measuredMs(warmKey),
      coldGuardMs: coldGuard?.budgetMs ?? null,
      warmGuardMs: warmGuard?.budgetMs ?? null,
      targetMs: target?.budgetMs ?? coldTarget?.budgetMs ?? null,
      verdict,
    };
  });
}

// Regressions and warm target misses fail a --enforce run; a cold miss never does.
export function judgementExitCode(rows: readonly CallJudgement[], enforce: boolean): 0 | 1 {
  return enforce && rows.some((row) => row.verdict === "regressed" || row.verdict === "target missed") ? 1 : 0;
}

const ms = (value: number | null): string => (value === null ? "n/a" : value.toFixed(1));

// One line per failure, naming the call, the measured time and the limit.
export function failureMessages(rows: readonly CallJudgement[]): string[] {
  const messages: string[] = [];
  for (const row of rows) {
    const label = `${row.size} ${row.call}`;
    if (row.verdict === "regressed") {
      const series: [string, number | null, number | null][] = [
        ["cold", row.coldMs, row.coldGuardMs],
        ["warm", row.warmMs, row.warmGuardMs],
      ];
      for (const [name, actual, guard] of series) {
        if (guard === null || (actual !== null && actual < guard)) continue;
        messages.push(`regressed: ${label} ${name} ${actual === null ? "not measured" : `${ms(actual)} ms`}, guard ${ms(guard)} ms`);
      }
    } else if (row.verdict === "target missed") {
      messages.push(`target missed: ${label} warm ${row.warmMs === null ? "not measured" : `${ms(row.warmMs)} ms`}, target ${ms(row.targetMs)} ms`);
    }
  }
  return messages;
}

// Words carry the verdict, so the table reads without color.
export function formatJudgement(rows: readonly CallJudgement[]): string {
  const lines = [
    "| Size (sessions x turns) | Call | Cold ms | Cold guard ms | Warm ms | Warm guard ms | Target ms | Verdict |",
    "| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |",
  ];
  for (const row of rows) {
    lines.push(
      `| ${row.size} | ${row.call} | ${ms(row.coldMs)} | ${ms(row.coldGuardMs)} | ${ms(row.warmMs)} | ${ms(row.warmGuardMs)} | ${ms(row.targetMs)} | ${row.verdict} |`,
    );
  }
  return `${lines.join("\n")}\n`;
}

export interface BaselineArgs {
  sizes: FixtureSize[];
  attempts: number;
  seed: number;
  jsonPath: string | undefined;
  enforce: boolean;
}

const SIZE_PATTERN = /^(\d{1,6})x(\d{1,6})$/;

function parseSizes(value: string): FixtureSize[] {
  const sizes = value.split(",").map((part) => {
    const match = SIZE_PATTERN.exec(part);
    if (match === null) throw new RangeError(`--sizes must look like 200x20,2000x20 (sessions x turns), got "${value}"`);
    return { sessions: Number(match[1]), turnsPerSession: Number(match[2]) };
  });
  assertSizes(sizes);
  return sizes;
}

function parseInteger(value: string, label: string, min: number, max: number): number {
  if (!/^\d{1,12}$/.test(value)) throw new RangeError(`${label} must be an integer from ${min} to ${max}, got "${value}"`);
  const parsed = Number(value);
  assertIntegerInRange(parsed, min, max, label);
  return parsed;
}

// Every problem is a RangeError so the CLI maps them all to exit code 2.
export function parseBaselineArgs(argv: readonly string[]): BaselineArgs {
  let sizes = [...DEFAULT_SIZES];
  let attempts = DEFAULT_ATTEMPTS;
  let seed = DEFAULT_SEED;
  let jsonPath: string | undefined;
  let enforce = false;
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index] as string;
    if (flag === "--enforce") {
      enforce = true;
      index -= 1;
      continue;
    }
    const value = argv[index + 1];
    if (!["--sizes", "--attempts", "--seed", "--json"].includes(flag)) throw new RangeError(`unknown argument "${flag}"`);
    if (value === undefined) throw new RangeError(`${flag} needs a value`);
    if (flag === "--sizes") sizes = parseSizes(value);
    else if (flag === "--attempts") attempts = parseInteger(value, "--attempts", MIN_ATTEMPTS, MAX_ATTEMPTS);
    else if (flag === "--seed") seed = parseInteger(value, "--seed", 0, MAX_SEED);
    else if (value === "") throw new RangeError("--json needs a path");
    else jsonPath = value;
  }
  return { sizes, attempts, seed, jsonPath, enforce };
}
