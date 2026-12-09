// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// @vitest-environment node

import fs from "node:fs";
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  DASHBOARD_TABS,
  DEFAULT_PROVIDER,
  DEFAULT_ROUTE,
  MAX_HASH_LENGTH,
  MAX_ID_LENGTH,
  MAX_SELECTION_VALUES,
  MAX_TURN,
  SELECTION_FIELDS,
  defaultTab,
  formatRoute,
  normalizeForHost,
  parseRoute,
  routeCapabilitiesFor,
} from "./route.js";
import type {
  CostFilters,
  DashboardTab,
  DashboardTabId,
  Route,
  RouteCapabilities,
  RouteFeatureFlags,
  SavingsFilters,
  SelectionField,
  Selections,
} from "./route.js";

// ---------------------------------------------------------------------------
// Helpers and builders (independent of the module under test)
// ---------------------------------------------------------------------------

type SessionRoute = Extract<Route, { kind: "session" }>;
type DashboardRoute = Extract<Route, { kind: "dashboard" }>;
type ScenarioRoute = Extract<Route, { kind: "scenario" }>;
type AnalyzeRoute = Extract<Route, { kind: "analyze" }>;
type RollupRoute = Extract<Route, { kind: "rollup" }>;
type SavingsRoute = Extract<Route, { kind: "savings" }>;
type CostOverTimeTab = Extract<DashboardTab, { id: "cost-over-time" }>;
type CompareTab = Extract<DashboardTab, { id: "compare" }>;

const FIELDS: readonly SelectionField[] = [
  "project", "repository", "vendor", "channel", "costBasis",
  "provider", "date", "hour", "session",
  "model", "trigger", "usage",
  "tool", "toolKind", "program", "outcome", "failureCategory",
  "findingKind", "severity", "findingCategory",
];

const DEFAULT_COST: CostFilters = { period: "last-90-days", unit: "AI_CREDITS", pricing: "as-of-use" };
const DEFAULT_SAVINGS: SavingsFilters = { days: 30, pricing: "as-of-use", simulated: false };

const learn: Route = { kind: "learn" };
const scen = (scenarioId: string, over: Partial<ScenarioRoute> = {}): Route => ({
  kind: "scenario", scenarioId, turn: 0, pane: "explanation", ...over,
});
const analyze = (over: Partial<AnalyzeRoute> = {}): Route => ({
  kind: "analyze", provider: "vscode", view: "turns", ...over,
});
const s1 = (over: Partial<SessionRoute> = {}): SessionRoute => ({
  kind: "session",
  provider: "vscode",
  sessionId: "s1",
  view: "turns",
  turn: 0,
  inspector: "none",
  pane: "explanation",
  replay: { channel: "session-channel", compare: false },
  ...over,
});
const rollup = (over: Partial<RollupRoute> = {}): Route => ({
  kind: "rollup", provider: "vscode", range: "30", ...over,
});
const dash = (over: Partial<DashboardRoute> = {}): DashboardRoute => ({
  kind: "dashboard", range: "30", basis: "preferred", selections: {}, tab: { id: "overview" }, ...over,
});
const savingsRoute = (over: Partial<SavingsFilters> = {}): SavingsRoute => ({
  kind: "savings", savings: { ...DEFAULT_SAVINGS, ...over },
});
const cost = (over: Partial<CostFilters> = {}): CostFilters => ({ ...DEFAULT_COST, ...over });
const cot = (over: Partial<CostOverTimeTab> = {}): DashboardTab => ({
  id: "cost-over-time", cost: DEFAULT_COST, bucket: "week", scale: "shared", ...over,
});
const cmp = (over: Partial<CompareTab> = {}): DashboardTab => ({
  id: "compare", cost: DEFAULT_COST, group: "auto", versus: "previous", ...over,
});
const projTab = (over: Partial<CostFilters> = {}): DashboardTab => ({ id: "project", cost: cost(over) });
const savTab = (over: Partial<SavingsFilters> = {}): DashboardTab => ({
  id: "savings", savings: { ...DEFAULT_SAVINGS, ...over },
});

const rt = (hash: string): string => formatRoute(parseRoute(hash));
const label = (s: string): string => (s.length > 70 ? `${JSON.stringify(s.slice(0, 50))}... (${s.length} units)` : JSON.stringify(s));
const padTo = (prefix: string, total: number): string => prefix + "a".repeat(total - prefix.length);

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const LONE_SURROGATE_G = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
const hasLoneSurrogate = (s: string): boolean => LONE_SURROGATE.test(s);
const wellFormed = (s: string): string => s.replace(LONE_SURROGATE_G, "�");

// encodeURIComponent output is limited to these characters; "%" is always followed by two upper-case hex digits.
const ALLOWED_OUTPUT = /^#\/[A-Za-z0-9\-_.!~*'()%/?&=,]*$/;
const LOWER_HEX_PERCENT = /%(?![0-9A-F]{2})/;

function hasUndefined(value: unknown): boolean {
  if (value === undefined) return true;
  if (Array.isArray(value)) return value.some(hasUndefined);
  if (typeof value === "object" && value !== null) {
    return Object.values(value as Record<string, unknown>).some(hasUndefined);
  }
  return false;
}

const PROVIDER_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MONTH_RE = /^[0-9]{4}-(0[1-9]|1[0-2])$/;
const opaqueOk = (s: unknown): boolean => typeof s === "string" && s.length >= 1 && s.length <= 512;
const oneOf = (v: unknown, set: readonly unknown[]): boolean => set.includes(v);
const turnOk = (t: unknown): boolean => typeof t === "number" && Number.isInteger(t) && t >= 0 && t <= 99999;

function costOk(c: CostFilters): boolean {
  return (
    oneOf(c.period, ["this-month", "last-month", "last-90-days", "this-year"]) &&
    oneOf(c.unit, ["AI_CREDITS", "USD"]) &&
    oneOf(c.pricing, ["as-of-use", "today"])
  );
}
function savingsOk(s: SavingsFilters): boolean {
  return (
    oneOf(s.days, [7, 30, 90]) &&
    oneOf(s.pricing, ["as-of-use", "today"]) &&
    typeof s.simulated === "boolean" &&
    (!("only" in s) || (typeof s.only === "string" && PROVIDER_RE.test(s.only)))
  );
}
function tabOk(t: DashboardTab): boolean {
  switch (t.id) {
    case "overview":
      return true;
    case "cost-over-time":
      return costOk(t.cost) && oneOf(t.bucket, ["day", "week", "month"]) && oneOf(t.scale, ["shared", "own"]);
    case "compare":
      return costOk(t.cost) && oneOf(t.group, ["auto", "project", "repository"]) && oneOf(t.versus, ["previous", "last-year"]);
    case "project":
      return costOk(t.cost);
    case "billing":
      return (
        (!("project" in t) || (typeof t.project === "string" && PROVIDER_RE.test(t.project))) &&
        (!("month" in t) || (typeof t.month === "string" && MONTH_RE.test(t.month)))
      );
    case "savings":
      return savingsOk(t.savings);
    default:
      return false;
  }
}
function selectionsOk(sel: Selections): boolean {
  for (const [k, v] of Object.entries(sel)) {
    if (!FIELDS.includes(k as SelectionField)) return false;
    if (!Array.isArray(v) || v.length < 1 || v.length > 100) return false;
    if (new Set(v).size !== v.length) return false;
    if (!v.every(opaqueOk)) return false;
  }
  return true;
}
// Structural validity per the spec's field rules (well-formedness of strings is checked separately).
function validRoute(r: Route): boolean {
  switch (r.kind) {
    case "learn":
    case "projects":
      return true;
    case "scenario":
      return opaqueOk(r.scenarioId) && turnOk(r.turn) && oneOf(r.pane, ["explanation", "vendors"]);
    case "analyze":
      return PROVIDER_RE.test(r.provider) && oneOf(r.view, ["turns", "audit"]);
    case "session":
      return (
        PROVIDER_RE.test(r.provider) &&
        opaqueOk(r.sessionId) &&
        oneOf(r.view, ["turns", "audit"]) &&
        turnOk(r.turn) &&
        oneOf(r.inspector, ["none", "turn", "prompt"]) &&
        oneOf(r.pane, ["explanation", "system-prompt", "tools"]) &&
        oneOf(r.replay.channel, ["session-channel", "copilot", "api"]) &&
        typeof r.replay.compare === "boolean" &&
        (!("model" in r.replay) || opaqueOk(r.replay.model))
      );
    case "rollup":
      return PROVIDER_RE.test(r.provider) && oneOf(r.range, ["7", "30", "90", "all"]);
    case "dashboard":
      return (
        oneOf(r.range, ["7", "30", "90", "all"]) &&
        oneOf(r.basis, ["preferred", "billed", "reported", "priced"]) &&
        selectionsOk(r.selections) &&
        tabOk(r.tab)
      );
    case "savings":
      return savingsOk(r.savings);
    default:
      return false;
  }
}

function assertTotal(s: string): Route {
  let route!: Route;
  expect(() => {
    route = parseRoute(s);
  }).not.toThrow();
  expect(hasUndefined(route)).toBe(false);
  expect(validRoute(route)).toBe(true);
  let out = "";
  expect(() => {
    out = formatRoute(route);
  }).not.toThrow();
  expect(out).toMatch(ALLOWED_OUTPUT);
  expect(out).not.toMatch(LOWER_HEX_PERCENT);
  return route;
}

// ---------------------------------------------------------------------------
// G1. Exports and constants
// ---------------------------------------------------------------------------

describe("G1 exports and constants", () => {
  it("scalar constants have the specified values and types", () => {
    expect(DEFAULT_PROVIDER).toBe("vscode");
    expect(MAX_HASH_LENGTH).toBe(8192);
    expect(MAX_ID_LENGTH).toBe(512);
    expect(MAX_TURN).toBe(99999);
    expect(MAX_SELECTION_VALUES).toBe(100);
    for (const v of [MAX_HASH_LENGTH, MAX_ID_LENGTH, MAX_TURN, MAX_SELECTION_VALUES]) {
      expect(typeof v).toBe("number");
    }
    expect(typeof DEFAULT_PROVIDER).toBe("string");
  });

  it("SELECTION_FIELDS has 20 fields in the section 2 order", () => {
    expect(SELECTION_FIELDS).toHaveLength(20);
    expect([...SELECTION_FIELDS]).toStrictEqual([...FIELDS]);
    expect(new Set(SELECTION_FIELDS).size).toBe(20);
    expect(Array.isArray(SELECTION_FIELDS)).toBe(true);
  });

  it("DASHBOARD_TABS lists the six tab ids in order", () => {
    expect([...DASHBOARD_TABS]).toStrictEqual(["overview", "cost-over-time", "compare", "project", "billing", "savings"]);
  });

  it("DEFAULT_ROUTE is the learn route", () => {
    expect(DEFAULT_ROUTE).toStrictEqual({ kind: "learn" });
    expect(parseRoute("")).toStrictEqual(DEFAULT_ROUTE);
  });

  it("the functions are exported", () => {
    for (const fn of [defaultTab, parseRoute, formatRoute, normalizeForHost, routeCapabilitiesFor]) {
      expect(typeof fn).toBe("function");
    }
  });

  const TAB_DEFAULTS: ReadonlyArray<readonly [DashboardTabId, DashboardTab]> = [
    ["overview", { id: "overview" }],
    ["cost-over-time", { id: "cost-over-time", cost: DEFAULT_COST, bucket: "week", scale: "shared" }],
    ["compare", { id: "compare", cost: DEFAULT_COST, group: "auto", versus: "previous" }],
    ["project", { id: "project", cost: DEFAULT_COST }],
    ["billing", { id: "billing" }],
    ["savings", { id: "savings", savings: { days: 30, pricing: "as-of-use", simulated: false } }],
  ];
  for (const [id, expected] of TAB_DEFAULTS) {
    it(`defaultTab(${id}) matches the defaults table`, () => {
      expect(defaultTab(id)).toStrictEqual(expected);
    });
    it(`the dashboard route with defaultTab(${id}) formats without a query and parses back`, () => {
      const r = dash({ tab: defaultTab(id) });
      const hash = formatRoute(r);
      expect(hash).not.toContain("?");
      expect(parseRoute(hash)).toStrictEqual(r);
    });
  }

  it("default routes parse from their bare hashes", () => {
    expect(parseRoute("#/learn")).toStrictEqual({ kind: "learn" });
    expect(parseRoute("#/analyze")).toStrictEqual({ kind: "analyze", provider: "vscode", view: "turns" });
    expect(parseRoute("#/analyze/rollup")).toStrictEqual({ kind: "rollup", provider: "vscode", range: "30" });
    expect(parseRoute("#/analyze/dashboard")).toStrictEqual({
      kind: "dashboard", range: "30", basis: "preferred", selections: {}, tab: { id: "overview" },
    });
    expect(parseRoute("#/analyze/projects")).toStrictEqual({ kind: "projects" });
    expect(parseRoute("#/analyze/savings")).toStrictEqual({
      kind: "savings", savings: { days: 30, pricing: "as-of-use", simulated: false },
    });
    expect(parseRoute("#/learn/scenario/x")).toStrictEqual({ kind: "scenario", scenarioId: "x", turn: 0, pane: "explanation" });
  });
});

// ---------------------------------------------------------------------------
// G2. parseRoute: every kind, every optional path part, every parameter
// ---------------------------------------------------------------------------

const PARSE_ROWS: ReadonlyArray<readonly [string, Route]> = [
  // learn and scenario
  ["#/learn/", learn],
  ["#/learn//", learn],
  ["#/learn?pane=vendors&provider=foo&range=7&days=7&replay=x", learn],
  ["#/learn/foo", learn],
  ["#/learn/analyze", learn],
  ["#/learn/scenario/x", scen("x")],
  ["#/learn/scenario/x/", scen("x")],
  ["#/learn/scenario/x/turn/0", scen("x")],
  ["#/learn/scenario/x/turn/1", scen("x", { turn: 1 })],
  ["#/learn/scenario/x/turn/99999?pane=vendors", scen("x", { turn: 99999, pane: "vendors" })],
  ["#/learn/scenario/x/turn/4/extra/y?pane=vendors", scen("x", { turn: 4, pane: "vendors" })],
  ["#/learn/scenario/x/turn/3/", scen("x", { turn: 3 })],
  ["#/learn/scenario/x?pane=system-prompt", scen("x")],
  ["#/learn/scenario/x?pane=tools", scen("x")],
  ["#/learn/scenario/x?pane=Vendors", scen("x")],
  ["#/learn/scenario/x?pane=explanation&pane=vendors", scen("x")],
  ["#/learn/scenario/x?pane=vendors&pane=explanation", scen("x", { pane: "vendors" })],
  ["#/learn/scenario/x?provider=foo&range=7&replay=m&f.model=a&days=7&compare=1", scen("x")],
  ["#/learn/scenario/x/inspect", scen("x")],
  ["#/learn/scenario/x/turn", scen("x")],
  ["#/learn/scenario/x/turn/", scen("x")],
  ["#/learn/scenario/a%2Fb", scen("a/b")],
  ["#/learn/scenario/..", scen("..")],
  ["#/learn/scenario/__proto__/turn/2", scen("__proto__", { turn: 2 })],
  ["#/learn/scenario/", learn],
  ["#/learn/scenario//turn/2", learn],
  ["#/learn/scenario/%", learn],
  ["#/learn/scenario/%E0%A4%A", learn],
  ["#/learn/scenario/x//turn/2", scen("x")],
  ["#/learn/Scenario/x", learn],
  ["#/learn/scenario/x/Turn/2", scen("x")],
  ["#/learn/scenario/x/turn/-1?pane=vendors", scen("x", { pane: "vendors" })],
  ["#/learn/scenario/x/turn/100000", scen("x")],
  // analyze
  ["#/analyze/", analyze()],
  ["#/analyze?provider=pi-agent", analyze({ provider: "pi-agent" })],
  ["#/analyze/audit/", analyze({ view: "audit" })],
  ["#/analyze/audit?provider=a1", analyze({ provider: "a1", view: "audit" })],
  ["#/analyze?pane=tools&range=7&replay=x&f.model=a&compare=1&days=7", analyze()],
  ["#/analyze/audit/session/s1", analyze({ view: "audit" })],
  ["#/analyze/audit/foo", analyze({ view: "audit" })],
  ["#/analyze/Audit", analyze()],
  ["#/analyze/AUDIT?provider=x", analyze({ provider: "x" })],
  ["#/analyze/foo/bar", analyze()],
  ["#/analyze/Session/s1", analyze()],
  ["#/analyze/Rollup", analyze()],
  ["#/analyze/constructor", analyze()],
  ["#/analyze/__proto__", analyze()],
  ["#/analyze/session", analyze()],
  ["#/analyze/session//", analyze()],
  ["#/analyze/session/?provider=pi-agent", analyze({ provider: "pi-agent" })],
  ["#/analyze/session?provider=claude-code&pane=tools", analyze({ provider: "claude-code" })],
  // rollup
  ["#/analyze/rollup/", rollup()],
  ["#/analyze/rollup/session/s1", rollup()],
  ["#/analyze/rollup?provider=a1&range=90", rollup({ provider: "a1", range: "90" })],
  ["#/analyze/rollup?range=7", rollup({ range: "7" })],
  ["#/analyze/rollup?range=30", rollup()],
  ["#/analyze/rollup?range=all&range=7", rollup({ range: "all" })],
  ["#/analyze/rollup?range=ALL&range=7", rollup()],
  ["#/analyze/rollup?range=7=8", rollup()],
  ["#/analyze/rollup?range=7?x", rollup()],
  ["#/analyze/rollup?range&range=7", rollup({ range: "7" })],
  ["#/analyze/rollup?=7&range=90", rollup({ range: "90" })],
  ["#/analyze/rollup?range=", rollup()],
  ["#/analyze/rollup?range=1", rollup()],
  ["#/analyze/rollup?range=07", rollup()],
  ["#/analyze/rollup?range=ninety", rollup()],
  ["#/analyze/rollup?pane=tools&basis=billed&days=7&f.model=a&replay=x&compare=1", rollup()],
  ["#/analyze/rollup?%72ange=7", rollup()],
  ["#/analyze/rollup?Range=7", rollup()],
  ["#/analyze/rollup?range=toString&provider=a", rollup({ provider: "a" })],
  ["#/analyze/rollup?range=__proto__", rollup()],
  // projects, savings
  ["#/analyze/projects?provider=foo&range=7&days=7&f.model=a", { kind: "projects" }],
  ["#/analyze/projects/", { kind: "projects" }],
  ["#/analyze/savings/", savingsRoute()],
  ["#/analyze/savings/foo?days=7", savingsRoute({ days: 7 })],
  ["#/analyze/savings?days=90", savingsRoute({ days: 90 })],
  ["#/analyze/savings?days=30", savingsRoute()],
  ["#/analyze/savings?pricing=today", savingsRoute({ pricing: "today" })],
  ["#/analyze/savings?pricing=as-of-use", savingsRoute()],
  ["#/analyze/savings?only=pi-agent", savingsRoute({ only: "pi-agent" })],
  ["#/analyze/savings?sim=1", savingsRoute({ simulated: true })],
  ["#/analyze/savings?sim=0", savingsRoute()],
  ["#/analyze/savings?sim=2", savingsRoute()],
  ["#/analyze/savings?sim=true", savingsRoute()],
  ["#/analyze/savings?days=7&pricing=today&only=a&sim=1", savingsRoute({ days: 7, pricing: "today", only: "a", simulated: true })],
  ["#/analyze/savings?sim=1&only=a&pricing=today&days=90", savingsRoute({ days: 90, pricing: "today", only: "a", simulated: true })],
  ["#/analyze/savings?provider=x&range=7&basis=billed&f.model=a&period=this-year&unit=USD&pane=tools", savingsRoute()],
  ["#/analyze/savings?days=14", savingsRoute()],
  ["#/analyze/savings?days=0", savingsRoute()],
  ["#/analyze/savings?days=07", savingsRoute()],
  ["#/analyze/savings?days=7.0", savingsRoute()],
  ["#/analyze/savings?days=", savingsRoute()],
  ["#/analyze/savings?days=1e1", savingsRoute()],
  ["#/analyze/savings?days=-7", savingsRoute()],
  ["#/analyze/savings?days=7&days=90", savingsRoute({ days: 7 })],
  ["#/analyze/savings?days=14&days=7", savingsRoute()],
  ["#/analyze/savings?only=Pi", savingsRoute()],
  ["#/analyze/savings?only=", savingsRoute()],
  ["#/analyze/savings?only=-a", savingsRoute()],
  ["#/analyze/savings?only=a_b", savingsRoute()],
  ["#/analyze/savings?only=a&only=b", savingsRoute({ only: "a" })],
  ["#/analyze/savings?only=Bad&only=ok", savingsRoute()],
  [`#/analyze/savings?only=${"a".repeat(64)}`, savingsRoute({ only: "a".repeat(64) })],
  [`#/analyze/savings?only=${"a".repeat(65)}`, savingsRoute()],
  ["#/analyze/savings?only=0", savingsRoute({ only: "0" })],
  ["#/analyze/savings?only=a-", savingsRoute({ only: "a-" })],
];

describe("G2 parseRoute: learn, scenario, analyze, rollup, projects, savings", () => {
  for (const [hash, expected] of PARSE_ROWS) {
    it(`parses ${label(hash)}`, () => {
      expect(parseRoute(hash)).toStrictEqual(expected);
    });
  }
});

describe("G2 parseRoute: session path parts and parameters", () => {
  const rows: ReadonlyArray<readonly [string, Route]> = [
    ["#/analyze/session/s1/", s1()],
    ["#/analyze/session/s1//", s1()],
    ["#/analyze/session/s1/audit", s1({ view: "audit" })],
    ["#/analyze/session/s1/audit/", s1({ view: "audit" })],
    ["#/analyze/session/s1/inspect", s1({ inspector: "turn" })],
    ["#/analyze/session/s1/inspect/", s1({ inspector: "turn" })],
    ["#/analyze/session/s1/prompt/inspect", s1({ inspector: "prompt" })],
    ["#/analyze/session/s1/inspect/prompt", s1({ inspector: "turn" })],
    ["#/analyze/session/s1/audit/prompt", s1({ view: "audit", inspector: "prompt" })],
    ["#/analyze/session/s1/audit/inspect", s1({ view: "audit", inspector: "turn" })],
    ["#/analyze/session/s1/audit/audit", s1({ view: "audit" })],
    ["#/analyze/session/s1/audit/turn/9", s1({ view: "audit", turn: 9 })],
    ["#/analyze/session/s1/turn/9/prompt", s1({ turn: 9, inspector: "prompt" })],
    ["#/analyze/session/s1/turn/12/inspect", s1({ turn: 12, inspector: "turn" })],
    ["#/analyze/session/s1/turn/12/inspect/", s1({ turn: 12, inspector: "turn" })],
    ["#/analyze/session/s1/turn/0/inspect", s1({ inspector: "turn" })],
    ["#/analyze/session/s1/turn/0/prompt", s1({ inspector: "prompt" })],
    ["#/analyze/session/s1/audit/turn/0", s1({ view: "audit" })],
    ["#/analyze/session/s1/turn/2/turn/3", s1({ turn: 2 })],
    ["#/analyze/session/s1/turn/2/audit/inspect", s1({ turn: 2 })],
    ["#/analyze/session/s1/turn/5/foo/inspect", s1({ turn: 5 })],
    ["#/analyze/session/s1/foo/turn/3", s1()],
    ["#/analyze/session/s1/Audit", s1()],
    ["#/analyze/session/s1/INSPECT", s1()],
    ["#/analyze/session/s1/Turn/3", s1()],
    ["#/analyze/session/s1/turn", s1()],
    ["#/analyze/session/s1/turn/", s1()],
    ["#/analyze/session/s1/turn//inspect", s1()],
    ["#/analyze/session/s1/audit//turn/2", s1({ view: "audit" })],
    ["#/analyze/session/s1//turn/2", s1()],
    ["#/analyze/session/s1/turn/abc/prompt?pane=tools", s1({ pane: "tools" })],
    ["#/analyze/session/s1/turn/12345", s1({ turn: 12345 })],
    ["#/analyze/session/s1/turn/10", s1({ turn: 10 })],
    ["#/analyze/session/s1/turn/9/", s1({ turn: 9 })],
    ["#/analyze/session/s1/audit/turn/5/prompt/", s1({ view: "audit", turn: 5, inspector: "prompt" })],
    // parameters, one at a time and combined
    ["#/analyze/session/s1?provider=pi-agent", s1({ provider: "pi-agent" })],
    ["#/analyze/session/s1?provider=Claude&pane=tools", s1({ pane: "tools" })],
    ["#/analyze/session/s1?pane=explanation", s1()],
    ["#/analyze/session/s1?pane=system-prompt", s1({ pane: "system-prompt" })],
    ["#/analyze/session/s1?pane=vendors", s1()],
    ["#/analyze/session/s1?pane=Tools", s1()],
    ["#/analyze/session/s1?pane=tools&pane=system-prompt", s1({ pane: "tools" })],
    ["#/analyze/session/s1?replay=gpt-5.4", s1({ replay: { model: "gpt-5.4", channel: "session-channel", compare: false } })],
    ["#/analyze/session/s1?replay=a%2Cb%26c%3Dd", s1({ replay: { model: "a,b&c=d", channel: "session-channel", compare: false } })],
    ["#/analyze/session/s1?replay=a?b", s1({ replay: { model: "a?b", channel: "session-channel", compare: false } })],
    ["#/analyze/session/s1?replay=a#b", s1({ replay: { model: "a#b", channel: "session-channel", compare: false } })],
    ["#/analyze/session/s1?replay=a=b", s1({ replay: { model: "a=b", channel: "session-channel", compare: false } })],
    ["#/analyze/session/s1?replay=%c3%a9", s1({ replay: { model: "é", channel: "session-channel", compare: false } })],
    ["#/analyze/session/s1?replay=%2F", s1({ replay: { model: "/", channel: "session-channel", compare: false } })],
    ["#/analyze/session/s1?replay=%252F", s1({ replay: { model: "%2F", channel: "session-channel", compare: false } })],
    ["#/analyze/session/s1?replay=%", s1()],
    ["#/analyze/session/s1?replay=%G0", s1()],
    ["#/analyze/session/s1?replay=%ED%A0%80", s1()],
    ["#/analyze/session/s1?replay=a%", s1()],
    ["#/analyze/session/s1?replay=&replay=x", s1()],
    ["#/analyze/session/s1?replay=x&replay=y", s1({ replay: { model: "x", channel: "session-channel", compare: false } })],
    ["#/analyze/session/s1?replay=%E0&replay=x", s1()],
    ["#/analyze/session/s1?replay=%20", s1({ replay: { model: " ", channel: "session-channel", compare: false } })],
    ["#/analyze/session/s1?channel=copilot", s1({ replay: { channel: "copilot", compare: false } })],
    ["#/analyze/session/s1?channel=api", s1({ replay: { channel: "api", compare: false } })],
    ["#/analyze/session/s1?channel=API", s1()],
    ["#/analyze/session/s1?channel=session_channel", s1()],
    ["#/analyze/session/s1?channel=", s1()],
    ["#/analyze/session/s1?compare=1", s1({ replay: { channel: "session-channel", compare: true } })],
    ["#/analyze/session/s1?compare=0", s1()],
    ["#/analyze/session/s1?compare=2", s1()],
    ["#/analyze/session/s1?compare=yes", s1()],
    ["#/analyze/session/s1?compare=true", s1()],
    ["#/analyze/session/s1?compare=TRUE", s1()],
    ["#/analyze/session/s1?compare=", s1()],
    ["#/analyze/session/s1?compare=1&compare=0", s1({ replay: { channel: "session-channel", compare: true } })],
    ["#/analyze/session/s1?compare=0&compare=1", s1()],
    ["#/analyze/session/s1?compare&compare=1", s1({ replay: { channel: "session-channel", compare: true } })],
    [
      "#/analyze/session/s1?compare=1&channel=api&replay=m",
      s1({ replay: { model: "m", channel: "api", compare: true } }),
    ],
    [
      "#/analyze/session/id9/audit/turn/12/prompt?provider=pi-agent&pane=system-prompt&replay=claude-x&channel=copilot&compare=1",
      s1({
        provider: "pi-agent", sessionId: "id9", view: "audit", turn: 12, inspector: "prompt", pane: "system-prompt",
        replay: { model: "claude-x", channel: "copilot", compare: true },
      }),
    ],
    [
      "#/analyze/session/id9/audit/turn/12/prompt?compare=1&channel=copilot&replay=claude-x&pane=system-prompt&provider=pi-agent",
      s1({
        provider: "pi-agent", sessionId: "id9", view: "audit", turn: 12, inspector: "prompt", pane: "system-prompt",
        replay: { model: "claude-x", channel: "copilot", compare: true },
      }),
    ],
    ["#/analyze/session/s1?range=7&basis=billed&days=7&f.model=a&period=this-year&only=x&sim=1", s1()],
    ["#/analyze/session/s1?&&range=7&&", s1()],
    ["#/analyze/session/s1?", s1()],
    ["#/analyze/session/s1?=&==&=x", s1()],
    ["#/analyze/session/s1?PANE=tools", s1()],
    ["#/analyze/session/s1?%70ane=tools", s1()],
    ["#/analyze/session/s1?__proto__=1&constructor=2&pane=tools&toString=3", s1({ pane: "tools" })],
    ["#/analyze/session/s1?pane=toString", s1()],
    ["#/analyze/session/s1?pane=__proto__&channel=constructor&compare=valueOf", s1()],
    // ids
    ["#/analyze/session/é", s1({ sessionId: "é" })],
    ["#/analyze/session/a b", s1({ sessionId: "a b" })],
    ["#/analyze/session/a#b", s1({ sessionId: "a#b" })],
    ["#/analyze/session/%c3%a9", s1({ sessionId: "é" })],
    ["#/analyze/session/%E6%97%A5%E6%9C%AC", s1({ sessionId: "日本" })],
    ["#/analyze/session/%f0%9f%98%80", s1({ sessionId: "😀" })],
    ["#/analyze/session/%252F", s1({ sessionId: "%2F" })],
    ["#/analyze/session/a%2Cb", s1({ sessionId: "a,b" })],
    ["#/analyze/session/a+b+c", s1({ sessionId: "a+b+c" })],
    ["#/analyze/session/%00", s1({ sessionId: "\u0000" })],
    ["#/analyze/session/__proto__", s1({ sessionId: "__proto__" })],
    ["#/analyze/session/constructor/turn/2", s1({ sessionId: "constructor", turn: 2 })],
    ["#/analyze/session/..", s1({ sessionId: ".." })],
    ["#/analyze/session/../turn/1", s1({ sessionId: "..", turn: 1 })],
    ["#/analyze/session/%2e%2e", s1({ sessionId: ".." })],
    ["#/analyze/session/%", analyze()],
    ["#/analyze/session/a%", analyze()],
    ["#/analyze/session/%G1", analyze()],
    ["#/analyze/session/%C3", analyze()],
    ["#/analyze/session/%C0%80", analyze()],
    ["#/analyze/session/%F4%90%80%80", analyze()],
    ["#/analyze/session/%E0%A4%A?provider=pi-agent", analyze({ provider: "pi-agent" })],
    ["#/analyze/session/s1/turn/2/%", s1({ turn: 2 })],
    ["#/analyze/audit/session/%", analyze({ view: "audit" })],
  ];
  for (const [hash, expected] of rows) {
    it(`parses ${label(hash)}`, () => {
      expect(parseRoute(hash)).toStrictEqual(expected);
    });
  }
});

// ---------------------------------------------------------------------------
// G2b. Dashboard
// ---------------------------------------------------------------------------

describe("G2 parseRoute: dashboard", () => {
  const rows: ReadonlyArray<readonly [string, Route]> = [
    ["#/analyze/dashboard/", dash()],
    ["#/analyze/dashboard//", dash()],
    ["#/analyze/dashboard/overview/", dash()],
    ["#/analyze/dashboard//compare", dash()],
    ["#/analyze/dashboard/Compare?range=7", dash({ range: "7" })],
    ["#/analyze/dashboard/BILLING?range=90&project=x", dash({ range: "90" })],
    ["#/analyze/dashboard/__proto__", dash()],
    ["#/analyze/dashboard/constructor?range=all", dash({ range: "all" })],
    ["#/analyze/dashboard/nope?range=7&basis=billed&f.model=a&period=this-year", dash({ range: "7", basis: "billed", selections: { model: ["a"] } })],
    ["#/analyze/dashboard/compare/extra/segments?range=7", dash({ range: "7", tab: cmp() })],
    ["#/analyze/dashboard/savings/x", dash({ tab: savTab() })],
    ["#/analyze/dashboard/billing/extra?month=2026-01", dash({ tab: { id: "billing", month: "2026-01" } })],
    [
      "#/analyze/dashboard/overview?period=this-year&bucket=day&unit=USD&days=7&project=x&month=2026-01&group=project&pricing=today&only=a&sim=1",
      dash(),
    ],
    ["#/analyze/dashboard?range=7", dash({ range: "7" })],
    ["#/analyze/dashboard?range=90", dash({ range: "90" })],
    ["#/analyze/dashboard?range=all", dash({ range: "all" })],
    ["#/analyze/dashboard?range=30", dash()],
    ["#/analyze/dashboard?range=0", dash()],
    ["#/analyze/dashboard?range=365", dash()],
    ["#/analyze/dashboard?basis=billed", dash({ basis: "billed" })],
    ["#/analyze/dashboard?basis=reported", dash({ basis: "reported" })],
    ["#/analyze/dashboard?basis=priced", dash({ basis: "priced" })],
    ["#/analyze/dashboard?basis=preferred", dash()],
    ["#/analyze/dashboard?basis=Billed", dash()],
    ["#/analyze/dashboard?basis=billed&basis=priced", dash({ basis: "billed" })],
    ["#/analyze/dashboard?basis=bogus&basis=priced", dash()],
    ["#/analyze/dashboard?basis=constructor&range=toString", dash()],
    ["#/analyze/dashboard?basis=reported&range=all", dash({ range: "all", basis: "reported" })],
    ["#/analyze/dashboard?range=7&provider=pi-agent&pane=tools&replay=m&compare=1&days=7", dash({ range: "7" })],
    // cost-over-time
    ["#/analyze/dashboard/cost-over-time", dash({ tab: cot() })],
    ["#/analyze/dashboard/cost-over-time/", dash({ tab: cot() })],
    [
      "#/analyze/dashboard/cost-over-time?range=all&basis=reported&period=this-month&bucket=month&scale=own&unit=USD&pricing=today&f.hour=9,10",
      dash({
        range: "all", basis: "reported", selections: { hour: ["9", "10"] },
        tab: cot({ cost: { period: "this-month", unit: "USD", pricing: "today" }, bucket: "month", scale: "own" }),
      }),
    ],
    ["#/analyze/dashboard/cost-over-time?bucket=day", dash({ tab: cot({ bucket: "day" }) })],
    ["#/analyze/dashboard/cost-over-time?bucket=month&scale=shared", dash({ tab: cot({ bucket: "month" }) })],
    ["#/analyze/dashboard/cost-over-time?bucket=year", dash({ tab: cot() })],
    ["#/analyze/dashboard/cost-over-time?bucket=Day", dash({ tab: cot() })],
    ["#/analyze/dashboard/cost-over-time?scale=own&scale=shared", dash({ tab: cot({ scale: "own" }) })],
    ["#/analyze/dashboard/cost-over-time?scale=OWN", dash({ tab: cot() })],
    ["#/analyze/dashboard/cost-over-time?period=this-month", dash({ tab: cot({ cost: cost({ period: "this-month" }) }) })],
    ["#/analyze/dashboard/cost-over-time?period=last-month", dash({ tab: cot({ cost: cost({ period: "last-month" }) }) })],
    ["#/analyze/dashboard/cost-over-time?period=this-year", dash({ tab: cot({ cost: cost({ period: "this-year" }) }) })],
    ["#/analyze/dashboard/cost-over-time?period=last-90-days", dash({ tab: cot() })],
    ["#/analyze/dashboard/cost-over-time?period=this_year", dash({ tab: cot() })],
    ["#/analyze/dashboard/cost-over-time?unit=USD", dash({ tab: cot({ cost: cost({ unit: "USD" }) }) })],
    ["#/analyze/dashboard/cost-over-time?unit=usd", dash({ tab: cot() })],
    ["#/analyze/dashboard/cost-over-time?unit=AI_CREDITS", dash({ tab: cot() })],
    ["#/analyze/dashboard/cost-over-time?pricing=today", dash({ tab: cot({ cost: cost({ pricing: "today" }) }) })],
    ["#/analyze/dashboard/cost-over-time?pricing=Today", dash({ tab: cot() })],
    [
      "#/analyze/dashboard/cost-over-time?group=project&versus=last-year&project=x&month=2026-01&days=7&only=a&sim=1",
      dash({ tab: cot() }),
    ],
    // compare
    [
      "#/analyze/dashboard/compare?range=90&basis=priced&period=last-month&unit=USD&pricing=today&group=project&versus=last-year",
      dash({
        range: "90", basis: "priced",
        tab: cmp({ cost: { period: "last-month", unit: "USD", pricing: "today" }, group: "project", versus: "last-year" }),
      }),
    ],
    ["#/analyze/dashboard/compare?group=repository", dash({ tab: cmp({ group: "repository" }) })],
    ["#/analyze/dashboard/compare?group=auto", dash({ tab: cmp() })],
    ["#/analyze/dashboard/compare?group=Project", dash({ tab: cmp() })],
    ["#/analyze/dashboard/compare?group=none", dash({ tab: cmp() })],
    ["#/analyze/dashboard/compare?versus=last-year", dash({ tab: cmp({ versus: "last-year" }) })],
    ["#/analyze/dashboard/compare?versus=previous", dash({ tab: cmp() })],
    ["#/analyze/dashboard/compare?versus=last_year", dash({ tab: cmp() })],
    ["#/analyze/dashboard/compare?bucket=day&scale=own&project=x&month=2026-01&days=7&sim=1", dash({ tab: cmp() })],
    ["#/analyze/dashboard/compare?versus=last-year&versus=previous", dash({ tab: cmp({ versus: "last-year" }) })],
    // project tab
    ["#/analyze/dashboard/project", dash({ tab: projTab() })],
    ["#/analyze/dashboard/project?period=this-year&unit=USD&pricing=today", dash({ tab: projTab({ period: "this-year", unit: "USD", pricing: "today" }) })],
    ["#/analyze/dashboard/project?group=project&versus=last-year&scale=own&month=2026-01", dash({ tab: projTab() })],
    ["#/analyze/dashboard/project?f.project=p&range=7", dash({ range: "7", selections: { project: ["p"] }, tab: projTab() })],
    // billing
    ["#/analyze/dashboard/billing", dash({ tab: { id: "billing" } })],
    ["#/analyze/dashboard/billing?project=portal", dash({ tab: { id: "billing", project: "portal" } })],
    ["#/analyze/dashboard/billing?month=2026-12", dash({ tab: { id: "billing", month: "2026-12" } })],
    ["#/analyze/dashboard/billing?month=2026-01&project=a-b-1", dash({ tab: { id: "billing", project: "a-b-1", month: "2026-01" } })],
    ["#/analyze/dashboard/billing?month=2026-00", dash({ tab: { id: "billing" } })],
    ["#/analyze/dashboard/billing?month=2026-1", dash({ tab: { id: "billing" } })],
    ["#/analyze/dashboard/billing?month=26-12", dash({ tab: { id: "billing" } })],
    ["#/analyze/dashboard/billing?month=12026-12", dash({ tab: { id: "billing" } })],
    ["#/analyze/dashboard/billing?month=2026-12-01", dash({ tab: { id: "billing" } })],
    ["#/analyze/dashboard/billing?month=2026/12", dash({ tab: { id: "billing" } })],
    ["#/analyze/dashboard/billing?month=2026-13", dash({ tab: { id: "billing" } })],
    ["#/analyze/dashboard/billing?month=2026-99", dash({ tab: { id: "billing" } })],
    ["#/analyze/dashboard/billing?month=0000-01", dash({ tab: { id: "billing", month: "0000-01" } })],
    ["#/analyze/dashboard/billing?month=9999-12", dash({ tab: { id: "billing", month: "9999-12" } })],
    ["#/analyze/dashboard/billing?month=2026-10", dash({ tab: { id: "billing", month: "2026-10" } })],
    ["#/analyze/dashboard/billing?month=&project=", dash({ tab: { id: "billing" } })],
    ["#/analyze/dashboard/billing?month=2026-11&month=2026-12", dash({ tab: { id: "billing", month: "2026-11" } })],
    ["#/analyze/dashboard/billing?month=bad&month=2026-12", dash({ tab: { id: "billing" } })],
    ["#/analyze/dashboard/billing?project=-a", dash({ tab: { id: "billing" } })],
    ["#/analyze/dashboard/billing?project=a_b", dash({ tab: { id: "billing" } })],
    ["#/analyze/dashboard/billing?project=A", dash({ tab: { id: "billing" } })],
    ["#/analyze/dashboard/billing?project=a%20b", dash({ tab: { id: "billing" } })],
    [`#/analyze/dashboard/billing?project=${"a".repeat(64)}`, dash({ tab: { id: "billing", project: "a".repeat(64) } })],
    [`#/analyze/dashboard/billing?project=${"a".repeat(65)}`, dash({ tab: { id: "billing" } })],
    ["#/analyze/dashboard/billing?period=this-year&unit=USD&pricing=today&bucket=day&group=project&days=7&sim=1&only=x", dash({ tab: { id: "billing" } })],
    ["#/analyze/dashboard/billing?project=p&f.project=q", dash({ selections: { project: ["q"] }, tab: { id: "billing", project: "p" } })],
    // savings tab
    ["#/analyze/dashboard/savings", dash({ tab: savTab() })],
    ["#/analyze/dashboard/savings?range=7&days=90", dash({ range: "7", tab: savTab({ days: 90 }) })],
    [
      "#/analyze/dashboard/savings?sim=1&only=pi-agent&pricing=today&days=7&basis=billed",
      dash({ basis: "billed", tab: savTab({ days: 7, pricing: "today", only: "pi-agent", simulated: true }) }),
    ],
    ["#/analyze/dashboard/savings?days=14&only=Bad&sim=yes&pricing=now", dash({ tab: savTab() })],
    ["#/analyze/dashboard/savings?f.model=a&days=7", dash({ selections: { model: ["a"] }, tab: savTab({ days: 7 }) })],
    ["#/analyze/dashboard/savings?period=this-year&unit=USD&bucket=day&group=project&versus=last-year&project=x&month=2026-01", dash({ tab: savTab() })],
  ];
  for (const [hash, expected] of rows) {
    it(`parses ${label(hash)}`, () => {
      expect(parseRoute(hash)).toStrictEqual(expected);
    });
  }
});

describe("G2 parseRoute: selections", () => {
  const sel = (field: SelectionField, raw: string): string => `#/analyze/dashboard?f.${field}=${raw}`;
  const rows: ReadonlyArray<readonly [string, Selections]> = [
    [sel("model", "a,b,c"), { model: ["a", "b", "c"] }],
    [sel("model", "c,b,a"), { model: ["c", "b", "a"] }],
    [sel("model", "b,A,a,B"), { model: ["b", "A", "a", "B"] }],
    [sel("model", "a,%61"), { model: ["a"] }],
    [sel("model", "a,a,a,a"), { model: ["a"] }],
    [sel("model", "%2c"), { model: [","] }],
    [sel("model", "%2C,%2c"), { model: [","] }],
    [sel("model", ",a,"), { model: ["a"] }],
    [sel("model", ","), {}],
    [sel("model", ",,,"), {}],
    [sel("model", "%"), {}],
    [sel("model", "%,a"), { model: ["a"] }],
    [sel("model", "%E0%A4%A,x"), { model: ["x"] }],
    [sel("model", "a,%ED%A0%80"), { model: ["a"] }],
    [sel("model", "a%2Fb"), { model: ["a/b"] }],
    [sel("model", "a+b"), { model: ["a+b"] }],
    [sel("model", "a%20b,a+b"), { model: ["a b", "a+b"] }],
    [sel("model", "%20"), { model: [" "] }],
    [sel("model", "%C3%A9,%c3%a9"), { model: ["é"] }],
    [sel("model", "%F0%9F%98%80,x"), { model: ["😀", "x"] }],
    [sel("model", `${"a".repeat(512)},x`), { model: ["a".repeat(512), "x"] }],
    [sel("model", `${"a".repeat(513)},x`), { model: ["x"] }],
    [sel("model", "a".repeat(513)), {}],
    [sel("model", "😀".repeat(256)), { model: ["😀".repeat(256)] }],
    [sel("model", `${"😀".repeat(256)}a`), {}],
    [sel("model", "é".repeat(512)), { model: ["é".repeat(512)] }],
    [sel("model", "é".repeat(513)), {}],
    [sel("model", "m=1"), { model: ["m=1"] }],
    [sel("model", "m?x"), { model: ["m?x"] }],
    [sel("model", "__proto__,constructor"), { model: ["__proto__", "constructor"] }],
    [sel("model", `${Array.from({ length: 100 }, (_, i) => `v${i}`).join(",")}`), { model: Array.from({ length: 100 }, (_, i) => `v${i}`) }],
    [sel("model", Array.from({ length: 101 }, (_, i) => `v${i}`).join(",")), {}],
    [sel("model", Array.from({ length: 1000 }, (_, i) => `v${i}`).join(",")), {}],
    // the 100-item limit counts raw items before empties and repeats are dropped
    [sel("model", `${Array.from({ length: 100 }, (_, i) => `v${i}`).join(",")},`), {}],
    [sel("model", "a,".repeat(101)), {}],
    [sel("model", "a,".repeat(99)), { model: ["a"] }],
    [sel("model", ",".repeat(100)), {}],
    [`#/analyze/dashboard?f.model=${Array.from({ length: 101 }, (_, i) => `v${i}`).join(",")}&f.tool=t`, { tool: ["t"] }],
    ["#/analyze/dashboard?f.model=a&f.model=b", { model: ["a"] }],
    ["#/analyze/dashboard?f.model=&f.model=b", {}],
    ["#/analyze/dashboard?f.model=a&f.tool=b,c", { model: ["a"], tool: ["b", "c"] }],
    ["#/analyze/dashboard?f.costBasis=billed", { costBasis: ["billed"] }],
    ["#/analyze/dashboard?f.costbasis=billed", {}],
    ["#/analyze/dashboard?f.Project=a", {}],
    ["#/analyze/dashboard?f.=a", {}],
    ["#/analyze/dashboard?f.project.x=a", {}],
    ["#/analyze/dashboard?f.%70roject=a", {}],
    ["#/analyze/dashboard?f.__proto__=a", {}],
    ["#/analyze/dashboard?f.constructor=a&f.toString=b&f.hasOwnProperty=c", {}],
    ["#/analyze/dashboard?F.project=a", {}],
    ["#/analyze/dashboard?f.project", {}],
    ["#/analyze/dashboard?f.project&f.project=a", { project: ["a"] }],
    ["#/analyze/dashboard?f.color=red&f.model=a", { model: ["a"] }],
    ["#/analyze/dashboard?project=a&model=b&repository=c", {}],
  ];
  for (const [hash, expected] of rows) {
    it(`parses ${label(hash)}`, () => {
      const route = parseRoute(hash);
      expect(route.kind).toBe("dashboard");
      expect(route.kind === "dashboard" ? route.selections : null).toStrictEqual(expected);
    });
  }

  it("every selection field is recognized, in any input order", () => {
    const reversed = [...FIELDS].reverse();
    const hash = `#/analyze/dashboard?${reversed.map((f) => `f.${f}=${f}1,${f}2`).join("&")}`;
    const expected: Record<string, string[]> = {};
    for (const f of FIELDS) expected[f] = [`${f}1`, `${f}2`];
    expect(parseRoute(hash)).toStrictEqual(dash({ selections: expected as Selections }));
  });

  it("selections apply on every tab", () => {
    for (const tab of ["overview", "cost-over-time", "compare", "project", "billing", "savings"]) {
      const route = parseRoute(`#/analyze/dashboard/${tab}?f.session=s%2C1,s2`);
      expect(route.kind === "dashboard" ? route.selections : null).toStrictEqual({ session: ["s,1", "s2"] });
    }
  });

  it("selections are ignored on non-dashboard kinds", () => {
    expect(parseRoute("#/analyze/rollup?f.model=a")).toStrictEqual(rollup());
    expect(parseRoute("#/analyze/savings?f.model=a")).toStrictEqual(savingsRoute());
    expect(parseRoute("#/analyze/session/s1?f.model=a")).toStrictEqual(s1());
    expect(parseRoute("#/analyze?f.model=a")).toStrictEqual(analyze());
  });
});

// ---------------------------------------------------------------------------
// G6. Numeric and length bounds
// ---------------------------------------------------------------------------

describe("G6 bounds", () => {
  const goodTurns: ReadonlyArray<readonly [string, number]> = [
    ["0", 0], ["1", 1], ["9", 9], ["10", 10], ["99", 99], ["12345", 12345], ["99999", 99999], ["10000", 10000],
  ];
  const badTurns = [
    "100000", "100001", "123456", "999999", "1e20", "1e5", "99999999999999999999", "9".repeat(400),
    "-1", "-0", "+1", "+0", "1.5", "1.0", "0.5", ".5", "01", "00", "007", "09999", "000001", " 1", "1 ", "1\n", "\n1",
    "0x10", "0b1", "0o7", "١", "１", "１２", "abc", "1a", "a1", "1_000", "Infinity", "NaN", "null", "undefined", "1,2", "1e", "e1",
  ];
  for (const [text, n] of goodTurns) {
    it(`session turn ${text} is accepted`, () => {
      expect(parseRoute(`#/analyze/session/s1/turn/${text}/prompt`)).toStrictEqual(s1({ turn: n, inspector: "prompt" }));
    });
    it(`scenario turn ${text} is accepted`, () => {
      expect(parseRoute(`#/learn/scenario/x/turn/${text}`)).toStrictEqual(scen("x", { turn: n }));
    });
  }
  for (const text of badTurns) {
    it(`session turn ${label(text)} gives turn 0 and parsing stops there`, () => {
      expect(parseRoute(`#/analyze/session/s1/audit/turn/${text}/inspect`)).toStrictEqual(s1({ view: "audit" }));
      expect(parseRoute(`#/analyze/session/s1/turn/${text}/prompt?pane=tools`)).toStrictEqual(s1({ pane: "tools" }));
    });
    it(`scenario turn ${label(text)} gives turn 0`, () => {
      expect(parseRoute(`#/learn/scenario/x/turn/${text}?pane=vendors`)).toStrictEqual(scen("x", { pane: "vendors" }));
    });
  }

  it("MAX_TURN is the largest turn that is written", () => {
    expect(formatRoute(s1({ turn: MAX_TURN }))).toBe("#/analyze/session/s1/turn/99999");
    expect(formatRoute(scen("x", { turn: MAX_TURN }))).toBe("#/learn/scenario/x/turn/99999");
  });

  const idLengths: ReadonlyArray<readonly [string, number, boolean]> = [
    ["a", 1, true], ["a", 2, true], ["a", 511, true], ["a", 512, true], ["a", 513, false], ["a", 514, false], ["a", 2000, false], ["a", 5000, false],
    ["é", 512, true], ["é", 513, false], ["é", 1000, false],
    ["😀", 256, true], ["😀", 257, false],
    ["日", 512, true], ["日", 513, false],
  ];
  for (const [ch, n, ok] of idLengths) {
    const id = ch.repeat(n);
    it(`session id of ${n} x ${ch} (${id.length} UTF-16 units) ${ok ? "is kept" : "falls back to analyze"}`, () => {
      const raw = parseRoute(`#/analyze/session/${id}/turn/2?provider=pi-agent`);
      const encoded = parseRoute(`#/analyze/session/${encodeURIComponent(id)}/turn/2?provider=pi-agent`);
      const expected = ok ? s1({ provider: "pi-agent", sessionId: id, turn: 2 }) : analyze({ provider: "pi-agent" });
      expect(raw).toStrictEqual(expected);
      if (id.length * 12 + 100 < MAX_HASH_LENGTH) expect(encoded).toStrictEqual(expected);
    });
    it(`scenario id of ${n} x ${ch} ${ok ? "is kept" : "falls back to learn"}`, () => {
      expect(parseRoute(`#/learn/scenario/${id}?pane=vendors`)).toStrictEqual(ok ? scen(id, { pane: "vendors" }) : learn);
    });
    it(`replay model of ${n} x ${ch} ${ok ? "is kept" : "is ignored"}`, () => {
      const expected = ok
        ? s1({ replay: { model: id, channel: "api", compare: false } })
        : s1({ replay: { channel: "api", compare: false } });
      expect(parseRoute(`#/analyze/session/s1?replay=${id}&channel=api`)).toStrictEqual(expected);
    });
  }

  it("a session id of 512 units formats and parses back whatever its characters", () => {
    for (const id of ["a".repeat(512), "é".repeat(512), "😀".repeat(256), "/".repeat(512), "%".repeat(512)]) {
      const hash = formatRoute(s1({ sessionId: id }));
      expect(parseRoute(hash)).toStrictEqual(s1({ sessionId: id }));
    }
  });

  it("session id, replay model and selection values of 512 units fit together", () => {
    const big = "é".repeat(512);
    const r = s1({ sessionId: big, replay: { model: big, channel: "copilot", compare: true } });
    const hash = formatRoute(r);
    expect(hash.length).toBeLessThanOrEqual(MAX_HASH_LENGTH);
    expect(parseRoute(hash)).toStrictEqual(r);
  });

  const hashRows: ReadonlyArray<readonly [string, Route]> = [
    [padTo("#/analyze?x=", 8192), analyze()],
    [padTo("#/analyze?x=", 8193), learn],
    [padTo("#/analyze?x=", 8200), learn],
    [padTo("#/analyze?x=", 100000), learn],
    [padTo("/analyze?x=", 8192), analyze()],
    [padTo("/analyze?x=", 8193), learn],
    [padTo("#/analyze/rollup?provider=pi-agent&x=", 8192), rollup({ provider: "pi-agent" })],
    [padTo("#/analyze/rollup?provider=pi-agent&x=", 8193), learn],
    [padTo("#/analyze/dashboard?f.model=a&x=", 8192), dash({ selections: { model: ["a"] } })],
    [padTo("#/analyze/dashboard?f.model=a&x=", 8193), learn],
    [padTo("#/learn/scenario/x?pane=vendors&z=", 8192), scen("x", { pane: "vendors" })],
    [padTo("#/learn/scenario/x?pane=vendors&z=", 8193), learn],
    [padTo("#/analyze/audit?x=", 9000), learn],
    [`#/analyze/session/${"a".repeat(8175)}`, learn],
    [`#/analyze/session/s1?replay=${"é".repeat(8200)}`, learn],
    ["a".repeat(8193), learn],
    ["#" + "/".repeat(8192), learn],
    ["#" + "/".repeat(8191), learn],
  ];
  for (const [hash, expected] of hashRows) {
    it(`hash of ${hash.length} units: ${label(hash)}`, () => {
      expect(parseRoute(hash)).toStrictEqual(expected);
    });
  }

  it("a 8192-unit hash and a 8193-unit hash that differ only by one trailing unit", () => {
    const base = padTo("#/analyze/session/s1/turn/2?pane=tools&x=", 8192);
    expect(parseRoute(base)).toStrictEqual(s1({ turn: 2, pane: "tools" }));
    expect(parseRoute(`${base}a`)).toStrictEqual(learn);
  });

  const providerRows: ReadonlyArray<readonly [string, boolean]> = [
    ["a", true], ["0", true], ["9z", true], ["a-b", true], ["a--b", true], ["a-", true], ["vscode", true], ["claude-code", true],
    ["a".repeat(63), true], ["a".repeat(64), true], ["a".repeat(65), false], ["a".repeat(200), false],
    ["", false], ["A", false], ["aB", false], ["Claude", false], ["-", false], ["-a", false], ["a_b", false], ["_a", false],
    ["a.b", false], ["a b", false], ["é", false], ["a%20b", false], ["a/b", false],
  ];
  for (const [p, ok] of providerRows) {
    it(`provider ${label(p)} ${ok ? "is kept" : "falls back to vscode"} on analyze, session and rollup`, () => {
      const want = ok ? p : "vscode";
      expect(parseRoute(`#/analyze?provider=${p}`)).toStrictEqual(analyze({ provider: want }));
      expect(parseRoute(`#/analyze/session/s1?provider=${p}`)).toStrictEqual(s1({ provider: want }));
      expect(parseRoute(`#/analyze/rollup?provider=${p}`)).toStrictEqual(rollup({ provider: want }));
    });
    it(`only ${label(p)} ${ok ? "is kept" : "is absent"} and project ${ok ? "is kept" : "is absent"}`, () => {
      expect(parseRoute(`#/analyze/savings?only=${p}`)).toStrictEqual(ok ? savingsRoute({ only: p }) : savingsRoute());
      expect(parseRoute(`#/analyze/dashboard/billing?project=${p}`)).toStrictEqual(
        dash({ tab: ok ? { id: "billing", project: p } : { id: "billing" } }),
      );
    });
  }
});

// ---------------------------------------------------------------------------
// G3. formatRoute canonical form and parameter order
// ---------------------------------------------------------------------------

describe("G3 formatRoute", () => {
  const rows: ReadonlyArray<readonly [Route, string]> = [
    [learn, "#/learn"],
    [scen("x"), "#/learn/scenario/x"],
    [scen("x", { turn: 5 }), "#/learn/scenario/x/turn/5"],
    [scen("x", { pane: "vendors" }), "#/learn/scenario/x?pane=vendors"],
    [scen("a b", { turn: 99999, pane: "vendors" }), "#/learn/scenario/a%20b/turn/99999?pane=vendors"],
    [analyze(), "#/analyze"],
    [analyze({ view: "audit" }), "#/analyze/audit"],
    [analyze({ provider: "pi-agent" }), "#/analyze?provider=pi-agent"],
    [analyze({ provider: "x1", view: "audit" }), "#/analyze/audit?provider=x1"],
    [s1(), "#/analyze/session/s1"],
    [s1({ view: "audit" }), "#/analyze/session/s1/audit"],
    [s1({ turn: 7 }), "#/analyze/session/s1/turn/7"],
    [s1({ inspector: "turn" }), "#/analyze/session/s1/inspect"],
    [s1({ inspector: "prompt", turn: 1, view: "audit" }), "#/analyze/session/s1/audit/turn/1/prompt"],
    [s1({ inspector: "prompt", turn: 0 }), "#/analyze/session/s1/prompt"],
    [s1({ pane: "system-prompt" }), "#/analyze/session/s1?pane=system-prompt"],
    [s1({ pane: "tools", provider: "claude-code" }), "#/analyze/session/s1?provider=claude-code&pane=tools"],
    [s1({ replay: { channel: "copilot", compare: false } }), "#/analyze/session/s1?channel=copilot"],
    [s1({ replay: { channel: "session-channel", compare: true } }), "#/analyze/session/s1?compare=1"],
    [s1({ replay: { model: "m", channel: "session-channel", compare: false } }), "#/analyze/session/s1?replay=m"],
    [s1({ replay: { model: "gpt-5.4", channel: "api", compare: true } }), "#/analyze/session/s1?replay=gpt-5.4&channel=api&compare=1"],
    [s1({ replay: { model: "a,b&c=d e", channel: "session-channel", compare: false } }), "#/analyze/session/s1?replay=a%2Cb%26c%3Dd%20e"],
    [s1({ provider: "vscode" }), "#/analyze/session/s1"],
    [rollup(), "#/analyze/rollup"],
    [rollup({ range: "all" }), "#/analyze/rollup?range=all"],
    [rollup({ provider: "x", range: "7" }), "#/analyze/rollup?provider=x&range=7"],
    [dash(), "#/analyze/dashboard"],
    [dash({ range: "90" }), "#/analyze/dashboard?range=90"],
    [dash({ basis: "priced" }), "#/analyze/dashboard?basis=priced"],
    [dash({ range: "7", basis: "billed" }), "#/analyze/dashboard?range=7&basis=billed"],
    [dash({ tab: cot() }), "#/analyze/dashboard/cost-over-time"],
    [dash({ tab: cot({ bucket: "week" }) }), "#/analyze/dashboard/cost-over-time"],
    [
      dash({ tab: cot({ cost: { period: "this-month", unit: "USD", pricing: "today" }, bucket: "month", scale: "own" }) }),
      "#/analyze/dashboard/cost-over-time?period=this-month&bucket=month&scale=own&unit=USD&pricing=today",
    ],
    [
      dash({ range: "all", basis: "reported", tab: cmp({ cost: cost({ period: "last-month", unit: "USD", pricing: "today" }), group: "repository", versus: "last-year" }) }),
      "#/analyze/dashboard/compare?range=all&basis=reported&period=last-month&unit=USD&pricing=today&group=repository&versus=last-year",
    ],
    [dash({ tab: cmp({ group: "auto" }) }), "#/analyze/dashboard/compare"],
    [dash({ tab: projTab({ unit: "USD" }) }), "#/analyze/dashboard/project?unit=USD"],
    [dash({ tab: projTab({ period: "this-year", pricing: "today" }) }), "#/analyze/dashboard/project?period=this-year&pricing=today"],
    [dash({ tab: { id: "billing" } }), "#/analyze/dashboard/billing"],
    [dash({ tab: { id: "billing", month: "2026-12" } }), "#/analyze/dashboard/billing?month=2026-12"],
    [dash({ tab: { id: "billing", month: "2026-12", project: "p" } }), "#/analyze/dashboard/billing?project=p&month=2026-12"],
    [dash({ tab: savTab({ days: 90 }) }), "#/analyze/dashboard/savings?days=90"],
    [dash({ range: "7", tab: savTab({ pricing: "today", simulated: true, only: "x", days: 7 }) }), "#/analyze/dashboard/savings?range=7&pricing=today&days=7&only=x&sim=1"],
    [savingsRoute(), "#/analyze/savings"],
    [savingsRoute({ days: 90 }), "#/analyze/savings?days=90"],
    [savingsRoute({ pricing: "today" }), "#/analyze/savings?pricing=today"],
    [savingsRoute({ only: "a" }), "#/analyze/savings?only=a"],
    [savingsRoute({ simulated: true }), "#/analyze/savings?sim=1"],
    [savingsRoute({ pricing: "today", days: 7, only: "a", simulated: true }), "#/analyze/savings?pricing=today&days=7&only=a&sim=1"],
    [{ kind: "projects" }, "#/analyze/projects"],
    // empty selection lists are left out
    [dash({ selections: { model: [] } }), "#/analyze/dashboard"],
    [dash({ selections: { model: [], tool: ["t"] } }), "#/analyze/dashboard?f.tool=t"],
  ];
  for (const [route, expected] of rows) {
    it(`formats ${expected}`, () => {
      expect(formatRoute(route)).toBe(expected);
    });
  }

  it("parameter order does not depend on object key order (reversed keys)", () => {
    const session: Route = {
      replay: { compare: true, model: "m", channel: "api" },
      pane: "tools", inspector: "prompt", turn: 3, view: "audit", sessionId: "s", provider: "pi-agent", kind: "session",
    };
    expect(formatRoute(session)).toBe("#/analyze/session/s/audit/turn/3/prompt?provider=pi-agent&pane=tools&replay=m&channel=api&compare=1");
    const compare: Route = {
      tab: { versus: "last-year", group: "project", cost: { pricing: "today", unit: "USD", period: "this-month" }, id: "compare" },
      selections: { repository: ["r"], project: ["p"] },
      basis: "billed", range: "7", kind: "dashboard",
    };
    expect(formatRoute(compare)).toBe(
      "#/analyze/dashboard/compare?range=7&basis=billed&period=this-month&unit=USD&pricing=today&group=project&versus=last-year&f.project=p&f.repository=r",
    );
    const savingsRoute: Route = { savings: { simulated: true, only: "x", pricing: "today", days: 7 }, kind: "savings" };
    expect(formatRoute(savingsRoute)).toBe("#/analyze/savings?pricing=today&days=7&only=x&sim=1");
    const billing: Route = {
      tab: { month: "2026-02", project: "p", id: "billing" }, selections: {}, basis: "priced", range: "all", kind: "dashboard",
    };
    expect(formatRoute(billing)).toBe("#/analyze/dashboard/billing?range=all&basis=priced&project=p&month=2026-02");
    const cotRoute: Route = {
      tab: { scale: "own", bucket: "day", cost: { pricing: "today", unit: "USD", period: "this-year" }, id: "cost-over-time" },
      selections: {}, basis: "preferred", range: "7", kind: "dashboard",
    };
    expect(formatRoute(cotRoute)).toBe("#/analyze/dashboard/cost-over-time?range=7&period=this-year&bucket=day&scale=own&unit=USD&pricing=today");
  });

  it("f.<field> parameters follow SELECTION_FIELDS order whatever the insertion order", () => {
    const reversed: Record<string, string[]> = {};
    FIELDS.forEach((f, i) => {
      reversed[f] = [`v${i}`];
    });
    const reversedKeys: Record<string, string[]> = {};
    for (const f of [...FIELDS].reverse()) reversedKeys[f] = reversed[f] as string[];
    const expected = `#/analyze/dashboard?${FIELDS.map((f, i) => `f.${f}=v${i}`).join("&")}`;
    expect(formatRoute(dash({ selections: reversedKeys as Selections }))).toBe(expected);
    expect(formatRoute(dash({ selections: reversed as Selections }))).toBe(expected);
  });

  it("each field in isolation is written as f.<field>", () => {
    for (const f of FIELDS) {
      expect(formatRoute(dash({ selections: { [f]: ["x"] } }))).toBe(`#/analyze/dashboard?f.${f}=x`);
    }
  });

  it("selections come after the other parameters", () => {
    expect(formatRoute(dash({ selections: { tool: ["t"] }, basis: "billed", range: "7" }))).toBe("#/analyze/dashboard?range=7&basis=billed&f.tool=t");
    expect(formatRoute(dash({ selections: { tool: ["t"] }, tab: savTab() }))).toBe("#/analyze/dashboard/savings?f.tool=t");
  });

  it("value order inside a field is preserved, not sorted or de-duplicated by case", () => {
    expect(formatRoute(dash({ selections: { model: ["z", "a", "m", "A"] } }))).toBe("#/analyze/dashboard?f.model=z,a,m,A");
    expect(formatRoute(dash({ selections: { model: ["b", "a"], tool: ["d", "c"] } }))).toBe("#/analyze/dashboard?f.model=b,a&f.tool=d,c");
  });

  it("a comma inside a value is written as %2C", () => {
    expect(formatRoute(dash({ selections: { model: ["a,b", "c"] } }))).toBe("#/analyze/dashboard?f.model=a%2Cb,c");
    expect(parseRoute("#/analyze/dashboard?f.model=a%2Cb,c")).toStrictEqual(dash({ selections: { model: ["a,b", "c"] } }));
  });

  it("percent-encoding is upper case", () => {
    expect(formatRoute(s1({ sessionId: "é" }))).toBe("#/analyze/session/%C3%A9");
    expect(formatRoute(s1({ sessionId: "ÿ" }))).toBe("#/analyze/session/%C3%BF");
    expect(formatRoute(s1({ sessionId: "úû" }))).toBe("#/analyze/session/%C3%BA%C3%BB");
    expect(formatRoute(s1({ sessionId: "日本" }))).toBe("#/analyze/session/%E6%97%A5%E6%9C%AC");
    expect(formatRoute(s1({ sessionId: "😀" }))).toBe("#/analyze/session/%F0%9F%98%80");
    expect(formatRoute(s1({ sessionId: "\n/\u007f" }))).toBe("#/analyze/session/%0A%2F%7F");
  });

  it("turn/0 and overview are never written", () => {
    expect(formatRoute(s1({ turn: 0, inspector: "turn" }))).toBe("#/analyze/session/s1/inspect");
    expect(formatRoute(scen("x", { turn: 0 }))).toBe("#/learn/scenario/x");
    expect(formatRoute(dash())).not.toContain("overview");
    expect(formatRoute(dash({ tab: { id: "overview" }, range: "7" }))).toBe("#/analyze/dashboard?range=7");
    expect(rt("#/analyze/dashboard/overview?range=7")).toBe("#/analyze/dashboard?range=7");
    expect(rt("#/learn/scenario/x/turn/0")).toBe("#/learn/scenario/x");
  });

  it("lone surrogates are replaced by U+FFFD before encoding and never throw", () => {
    const U = "%EF%BF%BD";
    expect(formatRoute(s1({ sessionId: "\uDC00" }))).toBe(`#/analyze/session/${U}`);
    expect(formatRoute(s1({ sessionId: "x\uD83D" }))).toBe(`#/analyze/session/x${U}`);
    expect(formatRoute(s1({ sessionId: "\uDC00\uD800" }))).toBe(`#/analyze/session/${U}${U}`);
    expect(formatRoute(s1({ sessionId: "a😀\uD800b" }))).toBe(`#/analyze/session/a%F0%9F%98%80${U}b`);
    expect(formatRoute(scen("\uD800x"))).toBe(`#/learn/scenario/${U}x`);
    expect(formatRoute(s1({ replay: { model: "m\uDFFF", channel: "session-channel", compare: false } }))).toBe(`#/analyze/session/s1?replay=m${U}`);
    expect(formatRoute(dash({ selections: { model: ["\uD800", "ok"] } }))).toBe(`#/analyze/dashboard?f.model=${U},ok`);
    expect(formatRoute(s1({ sessionId: "😀" }))).toBe("#/analyze/session/%F0%9F%98%80");
  });

  it("formatRoute does not mutate its input", () => {
    const r = dash({ selections: { model: ["b", "a"] }, tab: cmp() });
    const copy = structuredClone(r);
    formatRoute(r);
    expect(r).toStrictEqual(copy);
  });

  it("parseRoute is deterministic", () => {
    expect(parseRoute("#/analyze/dashboard?f.model=a")).toStrictEqual(parseRoute("#/analyze/dashboard?f.model=a"));
  });
});

describe("G3 parse then format: canonical strings", () => {
  const rows: ReadonlyArray<readonly [string, string]> = [
    ["#/analyze/session/s1?compare=1&pane=tools&provider=claude-code&replay=m&channel=api", "#/analyze/session/s1?provider=claude-code&pane=tools&replay=m&channel=api&compare=1"],
    ["#/analyze/session/s1?channel=api&compare=1", "#/analyze/session/s1?channel=api&compare=1"],
    ["#/analyze/session/s1?compare=1&channel=api", "#/analyze/session/s1?channel=api&compare=1"],
    ["#/analyze/session/s1?replay=m&provider=pi-agent", "#/analyze/session/s1?provider=pi-agent&replay=m"],
    ["#/analyze/session/s1?provider=vscode&pane=explanation&channel=session-channel&compare=0", "#/analyze/session/s1"],
    ["#/analyze/session/s1/audit/turn/0/inspect", "#/analyze/session/s1/audit/inspect"],
    ["#/analyze/session/s1/turn/2/audit", "#/analyze/session/s1/turn/2"],
    ["#/analyze/session/s1/inspect/turn/9", "#/analyze/session/s1/inspect"],
    ["#/analyze/session/s1/", "#/analyze/session/s1"],
    ["#/analyze/session/a%2fb%3f%26", "#/analyze/session/a%2Fb%3F%26"],
    ["#/analyze/session/a+b", "#/analyze/session/a%2Bb"],
    ["#/analyze/session/a b", "#/analyze/session/a%20b"],
    ["#/analyze/session/é", "#/analyze/session/%C3%A9"],
    ["#/analyze/session/%252F", "#/analyze/session/%252F"],
    ["#/analyze/session/'()*!~", "#/analyze/session/'()*!~"],
    ["#/analyze/session/%27%28%29%2A%21%7E", "#/analyze/session/'()*!~"],
    ["#/analyze/session/..", "#/analyze/session/.."],
    ["#/analyze/session/s1?replay=a+b&compare=1", "#/analyze/session/s1?replay=a%2Bb&compare=1"],
    ["#/analyze/rollup?range=30&provider=vscode", "#/analyze/rollup"],
    ["#/analyze/rollup?range=7&provider=a", "#/analyze/rollup?provider=a&range=7"],
    ["#/analyze/dashboard?f.tool=b&basis=billed&range=7", "#/analyze/dashboard?range=7&basis=billed&f.tool=b"],
    ["#/analyze/dashboard?f.findingCategory=c&f.project=p&f.hour=1&f.date=d", "#/analyze/dashboard?f.project=p&f.date=d&f.hour=1&f.findingCategory=c"],
    ["#/analyze/dashboard?f.model=b,a,b,,c", "#/analyze/dashboard?f.model=b,a,c"],
    ["#/analyze/dashboard?f.model=a%2cb,%2C", "#/analyze/dashboard?f.model=a%2Cb,%2C"],
    ["#/analyze/dashboard?f.model=x&f.model=y&f.tool=", "#/analyze/dashboard?f.model=x"],
    [
      "#/analyze/dashboard/cost-over-time?pricing=today&scale=own&unit=USD&bucket=month&period=this-month&basis=reported&range=all",
      "#/analyze/dashboard/cost-over-time?range=all&basis=reported&period=this-month&bucket=month&scale=own&unit=USD&pricing=today",
    ],
    [
      "#/analyze/dashboard/compare?versus=last-year&group=repository&pricing=today&unit=USD&period=this-year",
      "#/analyze/dashboard/compare?period=this-year&unit=USD&pricing=today&group=repository&versus=last-year",
    ],
    ["#/analyze/dashboard/compare?group=auto&versus=previous&period=last-90-days&unit=AI_CREDITS&pricing=as-of-use", "#/analyze/dashboard/compare"],
    ["#/analyze/dashboard/billing?month=2026-02&project=p&range=90", "#/analyze/dashboard/billing?range=90&project=p&month=2026-02"],
    ["#/analyze/dashboard/savings?sim=1&only=a&days=90&pricing=today&range=7", "#/analyze/dashboard/savings?range=7&pricing=today&days=90&only=a&sim=1"],
    ["#/analyze/dashboard/savings?days=30&sim=0&pricing=as-of-use", "#/analyze/dashboard/savings"],
    ["#/analyze/savings?sim=1&only=a&days=90&pricing=today", "#/analyze/savings?pricing=today&days=90&only=a&sim=1"],
    ["#/analyze/savings?sim=0&days=30", "#/analyze/savings"],
    ["#/analyze/audit?provider=vscode", "#/analyze/audit"],
    ["#/analyze/projects?x=1", "#/analyze/projects"],
    ["#/learn/scenario/a%20b/turn/3?pane=vendors", "#/learn/scenario/a%20b/turn/3?pane=vendors"],
    ["#/learn/scenario/x?pane=explanation", "#/learn/scenario/x"],
  ];
  for (const [input, expected] of rows) {
    it(`${label(input)} gives ${expected}`, () => {
      expect(rt(input)).toBe(expected);
    });
  }
});

// ---------------------------------------------------------------------------
// G4. Encoding
// ---------------------------------------------------------------------------

describe("G4 encoding", () => {
  const SPECIAL = [
    "/", "#", "?", "&", "=", ",", "%", "+", " ", ".", "..", "é", "日本", "😀", "%2F", "%25", "\\", ":", ";", "@", "$", "'", "(", ")", "*",
    "!", "~", "\"", "<", ">", "|", "`", "^", "{", "}", "[", "]", "a/b?c#d", "x&y=z", "a,b", "\u0000", "\n", "\u007f", "�", "__proto__",
  ];

  it("every printable ASCII character inside a session id: format equals encodeURIComponent and parses back", () => {
    for (let code = 0x20; code <= 0x7e; code += 1) {
      const id = `x${String.fromCharCode(code)}y`;
      const hash = `#/analyze/session/${encodeURIComponent(id)}`;
      expect(formatRoute(s1({ sessionId: id }))).toBe(hash);
      expect(parseRoute(hash)).toStrictEqual(s1({ sessionId: id }));
    }
  });

  it("special strings in a scenario id, replay model and selection value round-trip with exact encoding", () => {
    for (const v of SPECIAL) {
      const enc = encodeURIComponent(v);
      const rScen = scen(v, { turn: 2 });
      expect(formatRoute(rScen)).toBe(`#/learn/scenario/${enc}/turn/2`);
      expect(parseRoute(`#/learn/scenario/${enc}/turn/2`)).toStrictEqual(rScen);
      const rReplay = s1({ replay: { model: v, channel: "api", compare: false } });
      expect(formatRoute(rReplay)).toBe(`#/analyze/session/s1?replay=${enc}&channel=api`);
      expect(parseRoute(`#/analyze/session/s1?replay=${enc}&channel=api`)).toStrictEqual(rReplay);
      const rSel = dash({ selections: { model: [v, "z"] } });
      expect(formatRoute(rSel)).toBe(`#/analyze/dashboard?f.model=${enc},z`);
      expect(parseRoute(`#/analyze/dashboard?f.model=${enc},z`)).toStrictEqual(rSel);
    }
  });

  it("lower-case percent hex is accepted in ids, models and selection values and rewritten upper case", () => {
    for (const [lower, decoded] of [["%c3%a9", "é"], ["%e6%97%a5", "日"], ["%f0%9f%98%80", "😀"], ["%2f", "/"], ["%3f", "?"], ["%2b", "+"], ["%2c", ","], ["%3d", "="], ["%26", "&"], ["%23", "#"]] as const) {
      expect(parseRoute(`#/analyze/session/${lower}`)).toStrictEqual(s1({ sessionId: decoded }));
      expect(rt(`#/analyze/session/${lower}`)).toBe(`#/analyze/session/${encodeURIComponent(decoded)}`);
      expect(parseRoute(`#/analyze/session/s1?replay=${lower}`)).toStrictEqual(s1({ replay: { model: decoded, channel: "session-channel", compare: false } }));
      expect(parseRoute(`#/analyze/dashboard?f.model=${lower}`)).toStrictEqual(dash({ selections: { model: [decoded] } }));
    }
  });

  it("a plus is a literal plus in the path, in replay and in selections", () => {
    expect(parseRoute("#/analyze/session/a+b?replay=c+d")).toStrictEqual(
      s1({ sessionId: "a+b", replay: { model: "c+d", channel: "session-channel", compare: false } }),
    );
    expect(parseRoute("#/analyze/dashboard?f.model=a+b,+")).toStrictEqual(dash({ selections: { model: ["a+b", "+"] } }));
    expect(formatRoute(s1({ sessionId: "+" }))).toBe("#/analyze/session/%2B");
    expect(formatRoute(s1({ sessionId: " " }))).toBe("#/analyze/session/%20");
  });

  it("text that looks percent-encoded is kept literally and is not decoded twice", () => {
    for (const v of ["%2F", "%252F", "%E0%A4%A", "%", "%%", "%41", "100%"]) {
      const r = s1({ sessionId: v });
      expect(formatRoute(r)).toBe(`#/analyze/session/${encodeURIComponent(v)}`);
      expect(parseRoute(formatRoute(r))).toStrictEqual(r);
    }
    expect(formatRoute(s1({ sessionId: "%2F" }))).toBe("#/analyze/session/%252F");
  });

  it("bad percent-encoding in the path falls back to the parent route and keeps its parameters", () => {
    for (const bad of ["%", "%G1", "%E0%A4%A", "%ZZ", "%ED%A0%80", "%C3", "%8", "x%", "%%41", "%E0%A4", "%FF"]) {
      expect(parseRoute(`#/analyze/session/${bad}?provider=pi-agent&pane=tools`)).toStrictEqual(analyze({ provider: "pi-agent" }));
      expect(parseRoute(`#/analyze/audit/session/${bad}`)).toStrictEqual(analyze({ view: "audit" }));
      expect(parseRoute(`#/learn/scenario/${bad}?pane=vendors`)).toStrictEqual(learn);
    }
  });

  it("bad percent-encoding in a parameter drops only that parameter or value", () => {
    for (const bad of ["%", "%G1", "%E0%A4%A", "%ED%A0%80", "%E0"]) {
      expect(parseRoute(`#/analyze/session/s1?replay=${bad}&channel=api&pane=tools`)).toStrictEqual(
        s1({ pane: "tools", replay: { channel: "api", compare: false } }),
      );
      expect(parseRoute(`#/analyze/dashboard?f.model=${bad},ok,${bad}&f.tool=${bad}&range=7`)).toStrictEqual(
        dash({ range: "7", selections: { model: ["ok"] } }),
      );
    }
  });

  it("parameter names are compared literally and never decoded", () => {
    expect(parseRoute("#/analyze/rollup?%72ange=7&range=90")).toStrictEqual(rollup({ range: "90" }));
    expect(parseRoute("#/analyze/rollup?%72ange=7")).toStrictEqual(rollup());
    expect(parseRoute("#/analyze/dashboard?f%2Emodel=a")).toStrictEqual(dash());
    expect(parseRoute("#/analyze/dashboard?f.%6Dodel=a")).toStrictEqual(dash());
    expect(parseRoute("#/analyze/dashboard?range+=7")).toStrictEqual(dash());
  });

  it("parseRoute accepts unencoded non-ASCII and spaces in ids and canonicalises them", () => {
    expect(rt("#/analyze/session/Žluť😀")).toBe("#/analyze/session/%C5%BDlu%C5%A5%F0%9F%98%80");
    expect(rt("#/learn/scenario/日本")).toBe("#/learn/scenario/%E6%97%A5%E6%9C%AC");
  });
});

// ---------------------------------------------------------------------------
// G5. Syntactic fallback table: start, top level, trailing slash, order
// ---------------------------------------------------------------------------

describe("G5 syntactic fallbacks", () => {
  const toLearn = [
    "", "#", "#/", "/", "//", "#//", "#///", "#/?range=7", "?range=7", "#?range=7", "#/#", "##", "##/analyze", "# /analyze", " #/analyze", " /analyze",
    "#analyze", "analyze", "#analyze/session/s1", "#learn", "learn", "#x/learn", "#.", "#.analyze", "#\u0000", "\n", "#\n/analyze", "\uFEFF#/analyze",
    "#/Analyze", "#/ANALYZE", "#/Learn", "#/LEARN", "#/aNalyze", "#/analyze2", "#/analyzer", "#/analyse", "#/learns", "#/lear", "#/settings", // codespell:ignore analyse
    "#/unknown/x", "#/unknown", "#/rollup", "#/dashboard", "#/session/s1", "#/projects", "#/savings", "#/audit", "#//analyze", "#/ /analyze",
    "#/constructor", "#/__proto__", "#/toString", "#/hasOwnProperty", "#/valueOf",
    "#/foo?range=7&provider=x", "#/analyze%2Fsession", "#/analyze%2fsession/s1", "javascript:alert(1)", "http://x/#/analyze",
    "#/learn/../analyze", "#/ analyze",
  ];
  for (const hash of toLearn) {
    it(`${label(hash)} gives the learn route`, () => {
      expect(parseRoute(hash)).toStrictEqual(learn);
      expect(rt(hash)).toBe("#/learn");
    });
  }

  it("the leading # is optional, exactly one is removed", () => {
    expect(parseRoute("/analyze/audit")).toStrictEqual(analyze({ view: "audit" }));
    expect(parseRoute("#/analyze/audit")).toStrictEqual(analyze({ view: "audit" }));
    expect(parseRoute("/learn/scenario/x")).toStrictEqual(scen("x"));
    expect(parseRoute("/analyze/session/s1?compare=1")).toStrictEqual(s1({ replay: { channel: "session-channel", compare: true } }));
    expect(parseRoute("##/analyze/audit")).toStrictEqual(learn);
  });

  it("one trailing slash is ignored, a second one is an empty segment", () => {
    expect(rt("#/analyze/")).toBe("#/analyze");
    expect(rt("#/analyze//")).toBe("#/analyze");
    expect(rt("#/analyze///")).toBe("#/analyze");
    expect(rt("#/analyze/audit/")).toBe("#/analyze/audit");
    expect(rt("#/analyze/audit//")).toBe("#/analyze/audit");
    expect(rt("#/analyze/session/s1/")).toBe("#/analyze/session/s1");
    expect(rt("#/analyze/session/s1//")).toBe("#/analyze/session/s1");
    expect(rt("#/analyze/session/s1/turn/4/")).toBe("#/analyze/session/s1/turn/4");
    expect(rt("#/analyze/session/s1/turn/4//inspect")).toBe("#/analyze/session/s1/turn/4");
    expect(rt("#/analyze/session/s1/turn/4/inspect/")).toBe("#/analyze/session/s1/turn/4/inspect");
    expect(rt("#/analyze/dashboard/compare/")).toBe("#/analyze/dashboard/compare");
    expect(rt("#/analyze/dashboard/compare//")).toBe("#/analyze/dashboard/compare");
    expect(rt("#/analyze/dashboard//compare")).toBe("#/analyze/dashboard");
    expect(rt("#/analyze/rollup/?range=7")).toBe("#/analyze/rollup?range=7");
    expect(rt("#/analyze/savings/?days=7")).toBe("#/analyze/savings?days=7");
    expect(rt("#/learn/")).toBe("#/learn");
    expect(rt("#/learn/scenario/x/")).toBe("#/learn/scenario/x");
    expect(rt("#/learn/scenario/x//")).toBe("#/learn/scenario/x");
  });

  it("longest valid prefix wins for extra or out-of-order segments", () => {
    expect(rt("#/analyze/rollup/foo/bar")).toBe("#/analyze/rollup");
    expect(rt("#/analyze/projects/session/s1")).toBe("#/analyze/projects");
    expect(rt("#/analyze/savings/audit")).toBe("#/analyze/savings");
    expect(rt("#/analyze/audit/rollup")).toBe("#/analyze/audit");
    expect(rt("#/analyze/dashboard/billing/compare")).toBe("#/analyze/dashboard/billing");
    expect(rt("#/analyze/session/s1/audit/turn/2/inspect/extra")).toBe("#/analyze/session/s1/audit/turn/2/inspect");
    expect(rt("#/analyze/session/s1/prompt/turn/2")).toBe("#/analyze/session/s1/prompt");
    expect(rt("#/analyze/session/s1/inspect/audit")).toBe("#/analyze/session/s1/inspect");
    expect(rt("#/analyze/session/s1/turn/2/audit/inspect")).toBe("#/analyze/session/s1/turn/2");
    expect(rt("#/analyze/session/s1/turn/2/prompt/audit")).toBe("#/analyze/session/s1/turn/2/prompt");
    expect(rt("#/learn/scenario/x/turn/2/audit")).toBe("#/learn/scenario/x/turn/2");
    expect(rt("#/learn/scenario/x/audit/turn/2")).toBe("#/learn/scenario/x");
  });

  it("segments are case sensitive everywhere", () => {
    expect(rt("#/analyze/Audit")).toBe("#/analyze");
    expect(rt("#/analyze/Session/s1")).toBe("#/analyze");
    expect(rt("#/analyze/Dashboard/compare")).toBe("#/analyze");
    expect(rt("#/analyze/dashboard/Cost-Over-Time")).toBe("#/analyze/dashboard");
    expect(rt("#/analyze/dashboard/SAVINGS?days=7")).toBe("#/analyze/dashboard");
    expect(rt("#/analyze/session/s1/Prompt")).toBe("#/analyze/session/s1");
    expect(rt("#/analyze/session/s1/AUDIT/turn/2")).toBe("#/analyze/session/s1");
    expect(rt("#/learn/Scenario/x")).toBe("#/learn");
  });

  it("the query starts at the first question mark and parameters need an equals sign", () => {
    expect(rt("#/analyze/rollup?range=7?range=90")).toBe("#/analyze/rollup");
    expect(rt("#/analyze/rollup??range=7")).toBe("#/analyze/rollup");
    expect(rt("#/analyze/rollup?&&&range=7&&&")).toBe("#/analyze/rollup?range=7");
    expect(rt("#/analyze/rollup?range")).toBe("#/analyze/rollup");
    expect(rt("#/analyze/rollup?range&provider=a")).toBe("#/analyze/rollup?provider=a");
    expect(rt("#/analyze/rollup?=range&range=7")).toBe("#/analyze/rollup?range=7");
    expect(rt("#/analyze/rollup?range=7&range")).toBe("#/analyze/rollup?range=7");
    expect(rt("#/analyze/rollup?")).toBe("#/analyze/rollup");
    expect(rt("#/analyze/rollup?foo")).toBe("#/analyze/rollup");
    expect(rt("#/analyze/rollup?foo=1&bar=2")).toBe("#/analyze/rollup");
    expect(rt("#/analyze/rollup?foo=1&range=all&bar=2")).toBe("#/analyze/rollup?range=all");
    expect(rt("#/analyze/rollup?range=all#frag")).toBe("#/analyze/rollup");
    expect(rt("#/analyze/rollup?range = 7")).toBe("#/analyze/rollup");
  });

  it("duplicate parameters: the first occurrence wins even when it is invalid", () => {
    expect(rt("#/analyze/rollup?range=bad&range=7")).toBe("#/analyze/rollup");
    expect(rt("#/analyze/rollup?provider=Bad&provider=ok")).toBe("#/analyze/rollup");
    expect(rt("#/analyze/rollup?provider=ok&provider=Bad")).toBe("#/analyze/rollup?provider=ok");
    expect(rt("#/analyze/session/s1?replay=&replay=x")).toBe("#/analyze/session/s1");
    expect(rt("#/analyze/session/s1?replay=x&replay=")).toBe("#/analyze/session/s1?replay=x");
    expect(rt("#/analyze/dashboard?basis=billed&basis=priced&range=7&range=all")).toBe("#/analyze/dashboard?range=7&basis=billed");
    expect(rt("#/analyze/dashboard?f.model=a&f.model=b")).toBe("#/analyze/dashboard?f.model=a");
  });

  it("parameters that the kind or tab does not use are ignored", () => {
    expect(rt("#/analyze/session/s1?range=7&basis=billed")).toBe("#/analyze/session/s1");
    expect(rt("#/analyze?range=7&pane=tools")).toBe("#/analyze");
    expect(rt("#/analyze/rollup?pane=tools&basis=billed")).toBe("#/analyze/rollup");
    expect(rt("#/analyze/dashboard?provider=a&pane=tools&replay=x&channel=api&compare=1")).toBe("#/analyze/dashboard");
    expect(rt("#/analyze/dashboard/project?bucket=day&scale=own&group=project")).toBe("#/analyze/dashboard/project");
    expect(rt("#/analyze/dashboard/compare?bucket=day&days=7")).toBe("#/analyze/dashboard/compare");
    expect(rt("#/analyze/dashboard/cost-over-time?group=project&versus=last-year")).toBe("#/analyze/dashboard/cost-over-time");
    expect(rt("#/analyze/dashboard/savings?period=this-year&unit=USD")).toBe("#/analyze/dashboard/savings");
    expect(rt("#/analyze/dashboard/billing?pricing=today&unit=USD")).toBe("#/analyze/dashboard/billing");
    expect(rt("#/analyze/savings?unit=USD&period=this-year&range=7&provider=x")).toBe("#/analyze/savings");
    expect(rt("#/analyze/projects?range=7")).toBe("#/analyze/projects");
    expect(rt("#/learn?provider=x")).toBe("#/learn");
    expect(rt("#/learn/scenario/x?range=7&provider=x")).toBe("#/learn/scenario/x");
  });

  it("well-formed unknown providers are kept", () => {
    for (const p of ["foo", "x", "0", "claude-code", "pi-agent", "mitmproxy", "zz-top-9"]) {
      expect(parseRoute(`#/analyze?provider=${p}`)).toStrictEqual(analyze({ provider: p }));
      expect(parseRoute(`#/analyze/rollup?provider=${p}`)).toStrictEqual(rollup({ provider: p }));
    }
  });

  it("the hash length limit is checked before anything else", () => {
    expect(parseRoute(`#/analyze/audit?x=${"a".repeat(MAX_HASH_LENGTH)}`)).toStrictEqual(learn);
    expect(parseRoute("%".repeat(MAX_HASH_LENGTH + 1))).toStrictEqual(learn);
    expect(parseRoute("\uD800".repeat(MAX_HASH_LENGTH + 1))).toStrictEqual(learn);
    expect(parseRoute("#/analyze?x=" + "\u0000".repeat(MAX_HASH_LENGTH))).toStrictEqual(learn);
  });
});

// ---------------------------------------------------------------------------
// G7. Totality
// ---------------------------------------------------------------------------

const HOSTILE: readonly string[] = [
  "", "#", "#/", "%", "%%%", "#/%", "%00", "\u0000", "\n", "\r\n", "\t", "#\u0000", "\uD800", "\uDC00", "\uDBFF\uDBFF", "\uDC00\uD800",
  "#/analyze/session/%00", "#/analyze/session/\u0000", "#/analyze/session/a\nb", "#/analyze/session/\uD800", "#/analyze/session/x\uDC00y",
  "#/learn/scenario/\uDC00x", "#/analyze/session/s1?replay=\uD83D", "#/analyze/dashboard?f.model=\uD800,\uDC00",
  "#/analyze/rollup?__proto__=1&range=7", "#/analyze/dashboard?f.__proto__=a", "#/analyze/dashboard?f.constructor=a",
  "#/analyze/dashboard?f.hasOwnProperty=a&f.toString=b&f.valueOf=c", "#/analyze/dashboard?__proto__.x=1&constructor=1",
  "#/analyze/dashboard/__proto__", "#/analyze/dashboard/constructor?range=toString", "#/learn/scenario/x?pane=__proto__",
  "#/analyze/session/__proto__?replay=__proto__&channel=toString&compare=constructor", "#/__proto__", "#/constructor/prototype",
  `#/analyze/dashboard?${"f.model=a&".repeat(700)}`, `#/analyze/dashboard?f.model=${"a,".repeat(4000)}`,
  `#/analyze/dashboard?${Array.from({ length: 200 }, (_, i) => `f.model=${i}`).join("&")}`,
  "a".repeat(100000), "%".repeat(8192), "#" + "/".repeat(8191), "#/analyze" + "/".repeat(8000), `#/analyze/session/${"%C3%A9".repeat(1300)}`,
  `#/analyze/session/${"é".repeat(600)}`, "😀".repeat(5000), "\u202E#/analyze", "\uFEFF#/analyze", "#/analyze\u0000/audit",
  "#/analyze/session/s1/turn/\u0000", "#/analyze?provider=\u0000", "=", "&", "?&=&", "#/analyze?=&==&==", "#/analyze/dashboard/%E0%A4%A?range=7",
  "javascript:alert(1)", "#/analyze/session/../..", "#/analyze/session/%2e%2e/%2E", "#/analyze/session/%EF%BF%BD", "#/analyze/session/%F0%9F",
  "#/analyze/session/" + "%".repeat(500), "#/analyze/dashboard?f.model=" + "%2C".repeat(1000), "#/analyze/dashboard?f.model=" + "%".repeat(3000),
];

describe("G7 totality: hostile strings", () => {
  for (const s of HOSTILE) {
    it(`${label(s)} parses to a valid route and formats`, () => {
      const route = assertTotal(s);
      if (!hasLoneSurrogate(s)) {
        const f = formatRoute(route);
        if (f.length <= MAX_HASH_LENGTH) expect(parseRoute(f)).toStrictEqual(route);
      }
    });
  }

  it("object-prototype names never pollute results", () => {
    const r = parseRoute("#/analyze/dashboard?f.__proto__=a&f.constructor=b&__proto__=c");
    expect(r).toStrictEqual(dash());
    expect(Object.keys(r.kind === "dashboard" ? r.selections : { x: 1 })).toStrictEqual([]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(parseRoute("#/analyze/rollup?range=hasOwnProperty&provider=valueOf")).toStrictEqual(rollup());
  });
});

describe("G7 totality: arbitrary strings", () => {
  const seed = 20261209;
  it("fc.string() never throws and always yields a valid, formattable route", () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        assertTotal(s);
      }),
      { numRuns: 300, seed },
    );
  });
  it("fc.string({ unit: 'binary' }) never throws and always yields a formattable route", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 300 }), (s) => {
        const route = parseRoute(s);
        expect(hasUndefined(route)).toBe(false);
        expect(formatRoute(route)).toMatch(ALLOWED_OUTPUT);
      }),
      { numRuns: 300, seed },
    );
  });
  it("fc.string({ unit: 'grapheme' }) never throws", () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme", maxLength: 300 }), (s) => {
        assertTotal(s);
      }),
      { numRuns: 300, seed },
    );
  });
  it("near-grammar strings (hash, query separators, percent signs) are always valid routes", () => {
    const near = fc.stringMatching(/^#\/(learn|analyze)(\/[a-z0-9%._~-]{0,12}){0,6}(\?([a-z.]{1,9}=[A-Za-z0-9%,._+-]{0,10}&?){0,6})?$/);
    fc.assert(
      fc.property(near, (s) => {
        assertTotal(s);
      }),
      { numRuns: 300, seed },
    );
  });
  it("long unicode strings with a valid route prefix never throw", () => {
    const prefixes = ["#/analyze/session/", "#/learn/scenario/", "#/analyze/dashboard?f.model=", "#/analyze/session/s1?replay=", "#/analyze/rollup?provider="];
    fc.assert(
      fc.property(fc.constantFrom(...prefixes), fc.string({ unit: "binary", maxLength: 1200 }), (p, tail) => {
        const route = parseRoute(p + tail);
        expect(hasUndefined(route)).toBe(false);
        expect(formatRoute(route)).toMatch(ALLOWED_OUTPUT);
      }),
      { numRuns: 300, seed },
    );
  });
});

// ---------------------------------------------------------------------------
// G8. Round-trip laws (own arbitraries built from the type definition)
// ---------------------------------------------------------------------------

// fast-check 4 builds records with a null prototype by default, which toStrictEqual treats as different from parsed plain objects.
function rec<T extends Record<string, unknown>>(model: { [K in keyof T]: fc.Arbitrary<T[K]> }): fc.Arbitrary<T> {
  return fc.record(model, { noNullPrototype: true }) as fc.Arbitrary<T>;
}

const arbOpaque: fc.Arbitrary<string> = fc.oneof(
  fc.string({ unit: "binary", minLength: 1, maxLength: 40 }).map(wellFormed),
  fc.constantFrom("/", "#", "?", "%", "%25", "%2F", "+", " ", ",", "&", "=", ".", "..", "é", "😀", "日本", "a/b?c#d", "a,b", "x&y=z", "'()*!~", "__proto__"),
);
const arbProvider = fc.stringMatching(/^[a-z0-9][a-z0-9-]{0,20}$/);
const arbTurn = fc.oneof(fc.constant(0), fc.constant(1), fc.constant(MAX_TURN), fc.integer({ min: 0, max: MAX_TURN }));
const arbMonth = fc
  .tuple(fc.integer({ min: 0, max: 9999 }), fc.integer({ min: 1, max: 12 }))
  .map(([y, m]) => `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`);
const arbCost: fc.Arbitrary<CostFilters> = rec({
  period: fc.constantFrom("this-month", "last-month", "last-90-days", "this-year"),
  unit: fc.constantFrom("AI_CREDITS", "USD"),
  pricing: fc.constantFrom("as-of-use", "today"),
});
const arbSavingsFilters: fc.Arbitrary<SavingsFilters> = fc
  .tuple(
    rec({
      days: fc.constantFrom(...([7, 30, 90] as const)),
      pricing: fc.constantFrom("as-of-use", "today"),
      simulated: fc.boolean(),
    }),
    fc.option(arbProvider, { nil: undefined }),
  )
  .map(([base, only]) => (only === undefined ? base : { ...base, only }));
const arbTab: fc.Arbitrary<DashboardTab> = fc.oneof(
  fc.constant<DashboardTab>({ id: "overview" }),
  rec({
    id: fc.constant("cost-over-time" as const), cost: arbCost,
    bucket: fc.constantFrom("day", "week", "month"), scale: fc.constantFrom("shared", "own"),
  }),
  rec({
    id: fc.constant("compare" as const), cost: arbCost,
    group: fc.constantFrom("auto", "project", "repository"), versus: fc.constantFrom("previous", "last-year"),
  }),
  rec({ id: fc.constant("project" as const), cost: arbCost }),
  fc
    .tuple(fc.option(arbProvider, { nil: undefined }), fc.option(arbMonth, { nil: undefined }))
    .map(([project, month]): DashboardTab => ({
      id: "billing", ...(project === undefined ? {} : { project }), ...(month === undefined ? {} : { month }),
    })),
  arbSavingsFilters.map((savings): DashboardTab => ({ id: "savings", savings })),
);
const arbSelections: fc.Arbitrary<Selections> = fc
  .array(fc.tuple(fc.constantFrom(...FIELDS), fc.uniqueArray(arbOpaque, { minLength: 1, maxLength: 5 })), { maxLength: 4 })
  .map((pairs) => {
    const out: Partial<Record<SelectionField, readonly string[]>> = {};
    for (const [f, v] of pairs) if (!Object.hasOwn(out, f)) out[f] = v;
    return out;
  });
const arbReplay = fc
  .tuple(fc.constantFrom("session-channel", "copilot", "api"), fc.boolean(), fc.option(arbOpaque, { nil: undefined }))
  .map(([channel, compare, model]) => (model === undefined ? { channel, compare } : { model, channel, compare }));

const ROUTE_ARBS: Readonly<Record<Route["kind"], fc.Arbitrary<Route>>> = {
  learn: fc.constant<Route>({ kind: "learn" }),
  scenario: rec({
    kind: fc.constant("scenario" as const), scenarioId: arbOpaque, turn: arbTurn, pane: fc.constantFrom("explanation", "vendors"),
  }),
  analyze: rec({ kind: fc.constant("analyze" as const), provider: arbProvider, view: fc.constantFrom("turns", "audit") }),
  session: rec({
    kind: fc.constant("session" as const), provider: arbProvider, sessionId: arbOpaque, view: fc.constantFrom("turns", "audit"),
    turn: arbTurn, inspector: fc.constantFrom("none", "turn", "prompt"), pane: fc.constantFrom("explanation", "system-prompt", "tools"),
    replay: arbReplay,
  }),
  rollup: rec({ kind: fc.constant("rollup" as const), provider: arbProvider, range: fc.constantFrom("7", "30", "90", "all") }),
  dashboard: rec({
    kind: fc.constant("dashboard" as const), range: fc.constantFrom("7", "30", "90", "all"),
    basis: fc.constantFrom("preferred", "billed", "reported", "priced"), selections: arbSelections, tab: arbTab,
  }),
  savings: arbSavingsFilters.map((savings): Route => ({ kind: "savings", savings })),
  projects: fc.constant<Route>({ kind: "projects" }),
};
const arbRoute: fc.Arbitrary<Route> = fc.oneof(...Object.values(ROUTE_ARBS));
const SEED = 20261209;

describe("G8 round-trip laws", () => {
  it("the arbitraries only build structurally valid routes", () => {
    fc.assert(fc.property(arbRoute, (r) => validRoute(r) && !hasUndefined(r)), { numRuns: 300, seed: SEED });
  });

  for (const kind of Object.keys(ROUTE_ARBS) as Route["kind"][]) {
    it(`L1 round trip for kind ${kind}`, () => {
      fc.assert(
        fc.property(ROUTE_ARBS[kind], (r) => {
          const hash = formatRoute(r);
          fc.pre(hash.length <= MAX_HASH_LENGTH);
          expect(parseRoute(hash)).toStrictEqual(r);
        }),
        { numRuns: 300, seed: SEED },
      );
    });
  }

  it("L1 round trip for dashboard tabs with many selection fields and values", () => {
    const wide = fc
      .tuple(
        fc.uniqueArray(fc.constantFrom(...FIELDS), { minLength: 5, maxLength: 20 }),
        fc.uniqueArray(arbOpaque, { minLength: 1, maxLength: 12 }),
        arbTab,
      )
      .map(([fields, values, tab]): Route => {
        const selections: Partial<Record<SelectionField, readonly string[]>> = {};
        for (const f of [...fields].reverse()) selections[f] = values;
        return { kind: "dashboard", range: "all", basis: "billed", selections, tab };
      });
    fc.assert(
      fc.property(wide, (r) => {
        const hash = formatRoute(r);
        fc.pre(hash.length <= MAX_HASH_LENGTH);
        expect(parseRoute(hash)).toStrictEqual(r);
      }),
      { numRuns: 300, seed: SEED },
    );
  });

  it("L1 round trip with a selection list of exactly 100 values", () => {
    const values = Array.from({ length: MAX_SELECTION_VALUES }, (_, i) => `v${i}`);
    const r = dash({ selections: { model: values } });
    expect(parseRoute(formatRoute(r))).toStrictEqual(r);
  });

  it("L4 format is idempotent over parse", () => {
    fc.assert(
      fc.property(arbRoute, (r) => {
        const once = formatRoute(r);
        fc.pre(once.length <= MAX_HASH_LENGTH);
        expect(formatRoute(parseRoute(once))).toBe(once);
      }),
      { numRuns: 300, seed: SEED },
    );
  });

  it("L6 a route whose fields are all defaults formats without a question mark", () => {
    const defaults: Route[] = [
      learn, scen("x"), analyze(), analyze({ view: "audit" }), s1(), s1({ view: "audit", turn: 4, inspector: "turn" }), rollup(), dash(),
      dash({ tab: cot() }), dash({ tab: cmp() }), dash({ tab: projTab() }), dash({ tab: { id: "billing" } }), dash({ tab: savTab() }),
      savingsRoute(), { kind: "projects" },
    ];
    for (const r of defaults) expect(formatRoute(r)).not.toContain("?");
  });

  it("every canonical string starts with #/ and uses only encodeURIComponent output characters", () => {
    fc.assert(
      fc.property(arbRoute, (r) => {
        const hash = formatRoute(r);
        expect(hash).toMatch(ALLOWED_OUTPUT);
        expect(hash).not.toMatch(LOWER_HEX_PERCENT);
        expect(hash.startsWith("#/")).toBe(true);
      }),
      { numRuns: 300, seed: SEED },
    );
  });

  it("format output has at most one question mark and none inside the path", () => {
    fc.assert(
      fc.property(arbRoute, (r) => {
        const hash = formatRoute(r);
        const [path = "", ...rest] = hash.split("?");
        expect(rest.length).toBeLessThanOrEqual(1);
        expect(path).not.toMatch(/[&=,]/);
        if (rest.length === 1) expect(rest[0]).not.toBe("");
      }),
      { numRuns: 300, seed: SEED },
    );
  });

  it("L3 canonical: any input without lone surrogates reaches a fixed point after one format", () => {
    // parseRoute can return a route whose canonical form is longer than 8192 (raw non-ASCII
    // in a hash at the limit encodes to more units), and then formatRoute(...) re-parses to
    // learn. The law is therefore asserted only when the canonical string fits.
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 300 }), (s) => {
        fc.pre(!hasLoneSurrogate(s));
        const p = parseRoute(s);
        const f = formatRoute(p);
        expect(f.startsWith("#/")).toBe(true);
        if (f.length <= MAX_HASH_LENGTH) expect(parseRoute(f)).toStrictEqual(p);
      }),
      { numRuns: 300, seed: SEED },
    );
  });

  it("L3 canonical over near-grammar strings", () => {
    const near = fc.stringMatching(/^#\/(learn|analyze)(\/[a-z0-9%._~-]{0,12}){0,6}(\?([a-z.]{1,9}=[A-Za-z0-9%,._+-]{0,10}&?){0,6})?$/);
    fc.assert(
      fc.property(near, (s) => {
        const p = parseRoute(s);
        const f = formatRoute(p);
        expect(f.startsWith("#/")).toBe(true);
        expect(parseRoute(f)).toStrictEqual(p);
        expect(formatRoute(parseRoute(f))).toBe(f);
      }),
      { numRuns: 300, seed: SEED },
    );
  });

  it("L3 canonical over mutated canonical strings (truncated, edited, shuffled parameters)", () => {
    const mutated = fc
      .tuple(arbRoute, fc.nat(), fc.constantFrom("truncate", "insert", "delete", "reverse-query", "double-slash"), fc.constantFrom(..."%/?&=,.-aZ0 +#"))
      .map(([r, n, op, ch]) => {
        const s = formatRoute(r);
        const i = s.length === 0 ? 0 : n % s.length;
        switch (op) {
          case "truncate":
            return s.slice(0, i);
          case "insert":
            return s.slice(0, i) + ch + s.slice(i);
          case "delete":
            return s.slice(0, i) + s.slice(i + 1);
          case "reverse-query": {
            const q = s.indexOf("?");
            return q < 0 ? s : `${s.slice(0, q)}?${s.slice(q + 1).split("&").reverse().join("&")}`;
          }
          default:
            return s.replace(/\/([^/]*)$/, "//$1");
        }
      });
    fc.assert(
      fc.property(mutated, (s) => {
        fc.pre(s.length <= MAX_HASH_LENGTH);
        const p = assertTotal(s);
        const f = formatRoute(p);
        if (f.length <= MAX_HASH_LENGTH) expect(parseRoute(f)).toStrictEqual(p);
      }),
      { numRuns: 300, seed: SEED },
    );
  });

  it("parameter order is irrelevant on input: shuffled query parses like the canonical query", () => {
    fc.assert(
      fc.property(arbRoute, fc.nat(), (r, n) => {
        const hash = formatRoute(r);
        fc.pre(hash.length <= MAX_HASH_LENGTH);
        const q = hash.indexOf("?");
        fc.pre(q >= 0);
        const parts = hash.slice(q + 1).split("&");
        const k = n % parts.length;
        const rotated = [...parts.slice(k), ...parts.slice(0, k)];
        expect(parseRoute(`${hash.slice(0, q)}?${rotated.join("&")}`)).toStrictEqual(r);
      }),
      { numRuns: 300, seed: SEED },
    );
  });

  it("unknown parameters and defaults appended to a canonical hash change nothing", () => {
    fc.assert(
      fc.property(arbRoute, (r) => {
        const hash = formatRoute(r);
        fc.pre(hash.length < 7000);
        const sep = hash.includes("?") ? "&" : "?";
        expect(parseRoute(`${hash}${sep}zzz=1&f.zzz=a&novalue`)).toStrictEqual(r);
      }),
      { numRuns: 300, seed: SEED },
    );
  });

  it("parseRoute never returns an object with an undefined-valued key", () => {
    fc.assert(
      fc.property(arbRoute, (r) => {
        const hash = formatRoute(r);
        fc.pre(hash.length <= MAX_HASH_LENGTH);
        expect(hasUndefined(parseRoute(hash))).toBe(false);
      }),
      { numRuns: 300, seed: SEED },
    );
  });

  it("hasUndefined helper detects nested undefined (guards the checks above)", () => {
    expect(hasUndefined({ a: { b: [1, { c: undefined }] } })).toBe(true);
    expect(hasUndefined({ a: { b: [1, { c: 2 }] } })).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// G9. Host capability
// ---------------------------------------------------------------------------

const STANDALONE: RouteCapabilities = {
  dashboardTabs: ["overview", "cost-over-time", "compare", "project", "billing", "savings"],
  savings: "dashboard-tab", projectsEditor: true, replay: true, vendorsPane: true,
};
const EXT_PRICE_BOOK: RouteCapabilities = {
  dashboardTabs: ["overview", "cost-over-time", "compare"], savings: "view", projectsEditor: false, replay: true, vendorsPane: true,
};
const EXT_PLAIN: RouteCapabilities = {
  dashboardTabs: ["overview", "cost-over-time", "compare"], savings: "off", projectsEditor: false, replay: false, vendorsPane: true,
};
const NOTHING: RouteCapabilities = {
  dashboardTabs: ["overview"], savings: "off", projectsEditor: false, replay: false, vendorsPane: false,
};
const CAPS: ReadonlyArray<readonly [string, RouteCapabilities]> = [
  ["standalone", STANDALONE], ["extension with price book", EXT_PRICE_BOOK], ["extension plain", EXT_PLAIN], ["nothing", NOTHING],
];

function flags(n: number): RouteFeatureFlags {
  return {
    costAnalysis: (n & 1) !== 0, projectsAndBilling: (n & 2) !== 0, savingsReport: (n & 4) !== 0,
    sessionReplay: (n & 8) !== 0, vendorSimulation: (n & 16) !== 0,
  };
}
function expectedCaps(f: RouteFeatureFlags): RouteCapabilities {
  const tabs: DashboardTabId[] = ["overview"];
  if (f.costAnalysis) tabs.push("cost-over-time", "compare");
  if (f.costAnalysis && f.projectsAndBilling) tabs.push("project", "billing");
  if (f.savingsReport && f.projectsAndBilling) tabs.push("savings");
  return {
    dashboardTabs: tabs,
    savings: f.savingsReport && f.projectsAndBilling ? "dashboard-tab" : f.savingsReport ? "view" : "off",
    projectsEditor: f.projectsAndBilling, replay: f.sessionReplay, vendorsPane: f.vendorSimulation,
  };
}

describe("G9 routeCapabilitiesFor", () => {
  it("matches the spec's four product rows", () => {
    expect(routeCapabilitiesFor({ costAnalysis: true, projectsAndBilling: true, savingsReport: true, sessionReplay: true, vendorSimulation: true })).toStrictEqual(STANDALONE);
    expect(routeCapabilitiesFor({ costAnalysis: true, projectsAndBilling: false, savingsReport: true, sessionReplay: true, vendorSimulation: true })).toStrictEqual(EXT_PRICE_BOOK);
    expect(routeCapabilitiesFor({ costAnalysis: true, projectsAndBilling: false, savingsReport: false, sessionReplay: false, vendorSimulation: true })).toStrictEqual(EXT_PLAIN);
    expect(routeCapabilitiesFor({ costAnalysis: false, projectsAndBilling: false, savingsReport: false, sessionReplay: false, vendorSimulation: false })).toStrictEqual(NOTHING);
  });

  for (let n = 0; n < 32; n += 1) {
    const f = flags(n);
    it(`all 32 flag combinations: ${JSON.stringify(f)}`, () => {
      const caps = routeCapabilitiesFor(f);
      expect(caps).toStrictEqual(expectedCaps(f));
      expect(caps.dashboardTabs[0]).toBe("overview");
    });
  }

  it("does not mutate its input and returns independent objects", () => {
    const f = flags(31);
    const copy = { ...f };
    const a = routeCapabilitiesFor(f);
    expect(f).toStrictEqual(copy);
    expect(routeCapabilitiesFor(f)).toStrictEqual(a);
  });

  it("dashboard tabs are a subsequence of DASHBOARD_TABS", () => {
    for (let n = 0; n < 32; n += 1) {
      const order = routeCapabilitiesFor(flags(n)).dashboardTabs.map((t) => DASHBOARD_TABS.indexOf(t));
      expect(order).toStrictEqual([...order].sort((a, b) => a - b));
      expect(order.every((i) => i >= 0)).toBe(true);
    }
  });
});

describe("G9 normalizeForHost", () => {
  const ONLY_COMPARE: RouteCapabilities = {
    dashboardTabs: ["overview", "compare"], savings: "off", projectsEditor: true, replay: false, vendorsPane: false,
  };
  const BILLING_ONLY: RouteCapabilities = {
    dashboardTabs: ["overview", "billing", "savings"], savings: "view", projectsEditor: false, replay: true, vendorsPane: true,
  };
  const norm = (hash: string, caps: RouteCapabilities): string => formatRoute(normalizeForHost(parseRoute(hash), caps));

  const rows: ReadonlyArray<readonly [string, RouteCapabilities, string, string]> = [
    // savings route (rule 1)
    ["standalone", STANDALONE, "#/analyze/savings", "#/analyze/dashboard/savings"],
    ["standalone", STANDALONE, "#/analyze/savings?days=90&pricing=today&only=pi-agent&sim=1", "#/analyze/dashboard/savings?pricing=today&days=90&only=pi-agent&sim=1"],
    ["extension with price book", EXT_PRICE_BOOK, "#/analyze/savings?days=7&sim=1", "#/analyze/savings?days=7&sim=1"],
    ["extension with price book", EXT_PRICE_BOOK, "#/analyze/savings", "#/analyze/savings"],
    ["extension plain", EXT_PLAIN, "#/analyze/savings?days=90&only=a", "#/analyze/dashboard"],
    ["nothing", NOTHING, "#/analyze/savings?pricing=today&sim=1", "#/analyze/dashboard"],
    // savings tab (rule 2)
    ["standalone", STANDALONE, "#/analyze/dashboard/savings?range=7&days=90", "#/analyze/dashboard/savings?range=7&days=90"],
    ["extension with price book", EXT_PRICE_BOOK, "#/analyze/dashboard/savings?range=7&basis=billed&f.project=a&days=90&pricing=today&only=x&sim=1", "#/analyze/savings?pricing=today&days=90&only=x&sim=1"],
    ["extension with price book", EXT_PRICE_BOOK, "#/analyze/dashboard/savings", "#/analyze/savings"],
    ["extension plain", EXT_PLAIN, "#/analyze/dashboard/savings?range=90&basis=billed&days=7&f.tool=t", "#/analyze/dashboard?range=90&basis=billed&f.tool=t"],
    ["nothing", NOTHING, "#/analyze/dashboard/savings?range=all&f.model=a,b&sim=1", "#/analyze/dashboard?range=all&f.model=a,b"],
    // other tabs (rule 3)
    ["standalone", STANDALONE, "#/analyze/dashboard/billing?range=90&basis=priced&project=portal&month=2026-11", "#/analyze/dashboard/billing?range=90&basis=priced&project=portal&month=2026-11"],
    ["standalone", STANDALONE, "#/analyze/dashboard/project?period=this-year&unit=USD", "#/analyze/dashboard/project?period=this-year&unit=USD"],
    ["extension with price book", EXT_PRICE_BOOK, "#/analyze/dashboard/project?range=7&unit=USD&f.model=m", "#/analyze/dashboard?range=7&f.model=m"],
    ["extension with price book", EXT_PRICE_BOOK, "#/analyze/dashboard/billing?basis=reported&project=p&month=2026-01", "#/analyze/dashboard?basis=reported"],
    ["extension with price book", EXT_PRICE_BOOK, "#/analyze/dashboard/cost-over-time?range=all&bucket=day&scale=own", "#/analyze/dashboard/cost-over-time?range=all&bucket=day&scale=own"],
    ["extension with price book", EXT_PRICE_BOOK, "#/analyze/dashboard/compare?group=project&versus=last-year&f.repository=r", "#/analyze/dashboard/compare?group=project&versus=last-year&f.repository=r"],
    ["extension plain", EXT_PLAIN, "#/analyze/dashboard/billing?range=7&f.project=p", "#/analyze/dashboard?range=7&f.project=p"],
    ["nothing", NOTHING, "#/analyze/dashboard/compare?range=7&f.model=a", "#/analyze/dashboard?range=7&f.model=a"],
    ["nothing", NOTHING, "#/analyze/dashboard/cost-over-time?period=this-year&basis=priced&f.tool=t,u", "#/analyze/dashboard?basis=priced&f.tool=t,u"],
    ["nothing", NOTHING, "#/analyze/dashboard/project?unit=USD&f.session=s", "#/analyze/dashboard?f.session=s"],
    ["nothing", NOTHING, "#/analyze/dashboard?range=90&basis=billed&f.model=a,b", "#/analyze/dashboard?range=90&basis=billed&f.model=a,b"],
    ["nothing", NOTHING, "#/analyze/dashboard", "#/analyze/dashboard"],
    // projects (rule 4)
    ["standalone", STANDALONE, "#/analyze/projects", "#/analyze/projects"],
    ["extension with price book", EXT_PRICE_BOOK, "#/analyze/projects", "#/analyze/dashboard"],
    ["extension plain", EXT_PLAIN, "#/analyze/projects", "#/analyze/dashboard"],
    ["nothing", NOTHING, "#/analyze/projects", "#/analyze/dashboard"],
    // sessions (rule 5)
    ["standalone", STANDALONE, "#/analyze/session/s1/audit/turn/4/inspect?provider=pi-agent&pane=tools&replay=m&channel=api&compare=1", "#/analyze/session/s1/audit/turn/4/inspect?provider=pi-agent&pane=tools&replay=m&channel=api&compare=1"],
    ["extension with price book", EXT_PRICE_BOOK, "#/analyze/session/s1?replay=m&channel=api&compare=1", "#/analyze/session/s1?replay=m&channel=api&compare=1"],
    ["extension plain", EXT_PLAIN, "#/analyze/session/s1/audit/turn/4/inspect?provider=pi-agent&pane=tools&replay=m&channel=api&compare=1", "#/analyze/session/s1/audit/turn/4/inspect?provider=pi-agent&pane=tools"],
    ["extension plain", EXT_PLAIN, "#/analyze/session/s1?channel=copilot", "#/analyze/session/s1"],
    ["extension plain", EXT_PLAIN, "#/analyze/session/s1?compare=1", "#/analyze/session/s1"],
    ["nothing", NOTHING, "#/analyze/session/a%2Fb/prompt?pane=system-prompt&replay=x%2Cy&compare=1", "#/analyze/session/a%2Fb/prompt?pane=system-prompt"],
    ["nothing", NOTHING, "#/analyze/session/s1/turn/9", "#/analyze/session/s1/turn/9"],
    // scenarios (rule 6)
    ["standalone", STANDALONE, "#/learn/scenario/x/turn/3?pane=vendors", "#/learn/scenario/x/turn/3?pane=vendors"],
    ["extension with price book", EXT_PRICE_BOOK, "#/learn/scenario/x?pane=vendors", "#/learn/scenario/x?pane=vendors"],
    ["extension plain", EXT_PLAIN, "#/learn/scenario/x?pane=vendors", "#/learn/scenario/x?pane=vendors"],
    ["nothing", NOTHING, "#/learn/scenario/x/turn/3?pane=vendors", "#/learn/scenario/x/turn/3"],
    ["nothing", NOTHING, "#/learn/scenario/a%20b?pane=vendors", "#/learn/scenario/a%20b"],
    ["nothing", NOTHING, "#/learn/scenario/x/turn/3", "#/learn/scenario/x/turn/3"],
    // rule 7: everything else unchanged
    ["nothing", NOTHING, "#/learn", "#/learn"],
    ["nothing", NOTHING, "#/analyze", "#/analyze"],
    ["nothing", NOTHING, "#/analyze/audit?provider=foo", "#/analyze/audit?provider=foo"],
    ["nothing", NOTHING, "#/analyze/rollup?provider=a&range=all", "#/analyze/rollup?provider=a&range=all"],
    ["standalone", STANDALONE, "#/analyze/rollup?range=7", "#/analyze/rollup?range=7"],
    // hand-made capability sets, rules are defined on the capability fields
    ["only compare", ONLY_COMPARE, "#/analyze/dashboard/cost-over-time?range=7&bucket=day", "#/analyze/dashboard?range=7"],
    ["only compare", ONLY_COMPARE, "#/analyze/dashboard/project?f.model=a", "#/analyze/dashboard?f.model=a"],
    ["only compare", ONLY_COMPARE, "#/analyze/dashboard/compare?group=project&range=7", "#/analyze/dashboard/compare?range=7&group=project"],
    ["only compare", ONLY_COMPARE, "#/analyze/projects", "#/analyze/projects"],
    ["only compare", ONLY_COMPARE, "#/analyze/session/s1?replay=m", "#/analyze/session/s1"],
    ["billing and savings tabs", BILLING_ONLY, "#/analyze/dashboard/billing?project=p", "#/analyze/dashboard/billing?project=p"],
    ["billing and savings tabs", BILLING_ONLY, "#/analyze/dashboard/compare?range=7&f.model=a", "#/analyze/dashboard?range=7&f.model=a"],
    ["billing and savings tabs", BILLING_ONLY, "#/analyze/savings?days=7", "#/analyze/savings?days=7"],
    ["billing and savings tabs", BILLING_ONLY, "#/analyze/projects", "#/analyze/dashboard"],
  ];
  for (const [name, caps, input, expected] of rows) {
    it(`${name}: ${input} gives ${expected}`, () => {
      expect(norm(input, caps)).toBe(expected);
    });
  }

  it("savings route to dashboard tab builds the default dashboard with the same filters", () => {
    const r: Route = { kind: "savings", savings: { days: 7, pricing: "today", simulated: true, only: "x" } };
    expect(normalizeForHost(r, STANDALONE)).toStrictEqual({
      kind: "dashboard", range: "30", basis: "preferred", selections: {},
      tab: { id: "savings", savings: { days: 7, pricing: "today", simulated: true, only: "x" } },
    });
    expect(normalizeForHost(r, NOTHING)).toStrictEqual({ kind: "dashboard", range: "30", basis: "preferred", selections: {}, tab: { id: "overview" } });
    expect(normalizeForHost(r, EXT_PRICE_BOOK)).toStrictEqual(r);
  });

  it("savings tab to savings view keeps only the filters, otherwise keeps range, basis and selections", () => {
    const filters: SavingsFilters = { days: 90, pricing: "today", simulated: true, only: "pi-agent" };
    const r = dash({ range: "all", basis: "priced", selections: { model: ["a"], tool: ["b", "c"] }, tab: { id: "savings", savings: filters } });
    expect(normalizeForHost(r, EXT_PRICE_BOOK)).toStrictEqual({ kind: "savings", savings: filters });
    expect(normalizeForHost(r, EXT_PLAIN)).toStrictEqual({
      kind: "dashboard", range: "all", basis: "priced", selections: { model: ["a"], tool: ["b", "c"] }, tab: { id: "overview" },
    });
    expect(normalizeForHost(r, STANDALONE)).toStrictEqual(r);
  });

  it("dropped tab keeps range, basis and selections", () => {
    const r = dash({ range: "7", basis: "reported", selections: { project: ["p"], hour: ["1", "2"] }, tab: { id: "billing", project: "p", month: "2026-01" } });
    expect(normalizeForHost(r, EXT_PRICE_BOOK)).toStrictEqual({
      kind: "dashboard", range: "7", basis: "reported", selections: { project: ["p"], hour: ["1", "2"] }, tab: { id: "overview" },
    });
  });

  it("session without replay keeps every other field and drops the model", () => {
    const r = s1({
      provider: "pi-agent", sessionId: "a/b", view: "audit", turn: 7, inspector: "prompt", pane: "tools",
      replay: { model: "m", channel: "copilot", compare: true },
    });
    expect(normalizeForHost(r, EXT_PLAIN)).toStrictEqual({
      ...r, replay: { channel: "session-channel", compare: false },
    });
    expect(normalizeForHost(r, STANDALONE)).toStrictEqual(r);
    const noModel = s1({ replay: { channel: "api", compare: true } });
    expect(normalizeForHost(noModel, NOTHING)).toStrictEqual(s1());
  });

  it("scenario without the vendors pane keeps id and turn", () => {
    expect(normalizeForHost(scen("a/b", { turn: 12, pane: "vendors" }), NOTHING)).toStrictEqual(scen("a/b", { turn: 12 }));
    expect(normalizeForHost(scen("a/b", { turn: 12, pane: "vendors" }), EXT_PLAIN)).toStrictEqual(scen("a/b", { turn: 12, pane: "vendors" }));
  });

  it("projects without an editor becomes the default dashboard route", () => {
    expect(normalizeForHost({ kind: "projects" }, NOTHING)).toStrictEqual({
      kind: "dashboard", range: "30", basis: "preferred", selections: {}, tab: { id: "overview" },
    });
    expect(normalizeForHost({ kind: "projects" }, STANDALONE)).toStrictEqual({ kind: "projects" });
  });

  it("a route that is already allowed is returned deep-equal for every capability set", () => {
    const allowed: ReadonlyArray<readonly [string, RouteCapabilities, Route]> = [
      ["standalone", STANDALONE, dash({ range: "7", selections: { model: ["a"] }, tab: { id: "billing", project: "p", month: "2026-02" } })],
      ["standalone", STANDALONE, dash({ tab: savTab({ days: 7 }) })],
      ["standalone", STANDALONE, projTabRoute()],
      ["standalone", STANDALONE, { kind: "projects" }],
      ["standalone", STANDALONE, s1({ replay: { model: "m", channel: "api", compare: true } })],
      ["standalone", STANDALONE, scen("x", { pane: "vendors", turn: 4 })],
      ["extension with price book", EXT_PRICE_BOOK, savingsRoute({ days: 7, only: "a", simulated: true })],
      ["extension with price book", EXT_PRICE_BOOK, dash({ tab: cmp({ group: "project" }) })],
      ["extension with price book", EXT_PRICE_BOOK, s1({ replay: { model: "m", channel: "copilot", compare: false } })],
      ["extension plain", EXT_PLAIN, dash({ basis: "billed", tab: cot({ bucket: "day" }) })],
      ["extension plain", EXT_PLAIN, s1({ view: "audit", turn: 3 })],
      ["extension plain", EXT_PLAIN, scen("x", { pane: "vendors" })],
      ["nothing", NOTHING, dash({ range: "all", selections: { tool: ["t"] } })],
      ["nothing", NOTHING, scen("x", { turn: 2 })],
      ["nothing", NOTHING, learn],
      ["nothing", NOTHING, analyze({ view: "audit", provider: "foo" })],
      ["nothing", NOTHING, rollup({ range: "7", provider: "x" })],
    ];
    for (const [, caps, route] of allowed) {
      const before = structuredClone(route);
      expect(normalizeForHost(route, caps)).toStrictEqual(route);
      expect(route).toStrictEqual(before);
    }
  });

  const MATRIX_HASHES = [
    "#/learn", "#/learn/scenario/x", "#/learn/scenario/x/turn/3?pane=vendors", "#/analyze", "#/analyze/audit?provider=foo", "#/analyze/rollup?range=all",
    "#/analyze/session/s1", "#/analyze/session/s1/audit/turn/2/inspect?replay=m&channel=api&compare=1&pane=tools",
    "#/analyze/session/s1?replay=m", "#/analyze/dashboard", "#/analyze/dashboard?range=7&f.model=a",
    "#/analyze/dashboard/cost-over-time?bucket=day", "#/analyze/dashboard/compare?group=project",
    "#/analyze/dashboard/project?unit=USD", "#/analyze/dashboard/billing?project=p&month=2026-01", "#/analyze/dashboard/savings?days=7&only=a",
    "#/analyze/savings", "#/analyze/savings?days=90&sim=1&pricing=today", "#/analyze/projects",
  ];
  for (const [name, caps] of CAPS) {
    it(`${name}: every route kind normalizes to an allowed, idempotent, round-trippable route`, () => {
      for (const hash of MATRIX_HASHES) {
        const r = parseRoute(hash);
        const n = normalizeForHost(r, caps);
        expect(normalizeForHost(n, caps)).toStrictEqual(n);
        expect(parseRoute(formatRoute(n))).toStrictEqual(n);
        expect(hasUndefined(n)).toBe(false);
        expect(validRoute(n)).toBe(true);
        if (n.kind === "dashboard") expect(caps.dashboardTabs).toContain(n.tab.id);
        if (n.kind === "savings") expect(caps.savings).toBe("view");
        if (n.kind === "projects") expect(caps.projectsEditor).toBe(true);
        if (n.kind === "session" && !caps.replay) expect(n.replay).toStrictEqual({ channel: "session-channel", compare: false });
        if (n.kind === "scenario" && !caps.vendorsPane) expect(n.pane).toBe("explanation");
        if (["learn", "analyze", "rollup"].includes(r.kind)) expect(n).toStrictEqual(r);
        if (r.kind === "session") expect({ ...n, replay: null }).toStrictEqual({ ...r, replay: null });
      }
    });
  }

  it("a savings link is portable across hosts", () => {
    expect(norm("#/analyze/dashboard/savings?days=7", EXT_PRICE_BOOK)).toBe("#/analyze/savings?days=7");
    expect(norm("#/analyze/savings?days=7", STANDALONE)).toBe("#/analyze/dashboard/savings?days=7");
    expect(norm("#/analyze/dashboard/savings?days=7", STANDALONE)).toBe("#/analyze/dashboard/savings?days=7");
    expect(norm("#/analyze/savings?days=7", EXT_PRICE_BOOK)).toBe("#/analyze/savings?days=7");
  });

  it("normalizeForHost does not mutate its input or its capabilities", () => {
    const r = parseRoute("#/analyze/session/s1?replay=m&channel=api&compare=1");
    const copy = structuredClone(r);
    const caps = structuredClone(NOTHING);
    normalizeForHost(r, caps);
    expect(r).toStrictEqual(copy);
    expect(caps).toStrictEqual(NOTHING);
  });

  function projTabRoute(): Route {
    return dash({ tab: projTab({ unit: "USD" }) });
  }
});

describe("G9 normalize properties", () => {
  const arbFlags = rec({
    costAnalysis: fc.boolean(), projectsAndBilling: fc.boolean(), savingsReport: fc.boolean(),
    sessionReplay: fc.boolean(), vendorSimulation: fc.boolean(),
  });
  it("L5 idempotent, round-trippable and allowed under capabilities built from feature flags", () => {
    fc.assert(
      fc.property(arbRoute, arbFlags, (r, f) => {
        const caps = routeCapabilitiesFor(f);
        const n = normalizeForHost(r, caps);
        expect(normalizeForHost(n, caps)).toStrictEqual(n);
        const hash = formatRoute(n);
        if (hash.length <= MAX_HASH_LENGTH) expect(parseRoute(hash)).toStrictEqual(n);
        expect(hasUndefined(n)).toBe(false);
        if (n.kind === "dashboard") expect(caps.dashboardTabs).toContain(n.tab.id);
        if (n.kind === "savings") expect(caps.savings).toBe("view");
        if (n.kind === "projects") expect(caps.projectsEditor).toBe(true);
        if (n.kind === "session" && !caps.replay) expect(n.replay).toStrictEqual({ channel: "session-channel", compare: false });
        if (n.kind === "scenario" && !caps.vendorsPane) expect(n.pane).toBe("explanation");
        if (r.kind === "learn" || r.kind === "analyze" || r.kind === "rollup") expect(n).toStrictEqual(r);
      }),
      { numRuns: 300, seed: SEED },
    );
  });
  it("a normalized route is a fixed point and an allowed route is untouched", () => {
    fc.assert(
      fc.property(arbRoute, arbFlags, (r, f) => {
        const caps = routeCapabilitiesFor(f);
        const n = normalizeForHost(r, caps);
        expect(normalizeForHost(n, caps)).toStrictEqual(n);
        if (formatRoute(r) === formatRoute(n)) expect(n).toStrictEqual(r);
      }),
      { numRuns: 300, seed: SEED },
    );
  });
  it("normalizing with all features on never changes a route except savings view to tab", () => {
    const all = routeCapabilitiesFor({ costAnalysis: true, projectsAndBilling: true, savingsReport: true, sessionReplay: true, vendorSimulation: true });
    fc.assert(
      fc.property(arbRoute, (r) => {
        const n = normalizeForHost(r, all);
        if (r.kind === "savings") expect(n).toStrictEqual(dash({ tab: { id: "savings", savings: r.savings } }));
        else expect(n).toStrictEqual(r);
      }),
      { numRuns: 300, seed: SEED },
    );
  });
});

// ---------------------------------------------------------------------------
// G10. Purity and file rules
// ---------------------------------------------------------------------------

describe("G10 purity of route.ts", () => {
  const source = fs.readFileSync(new URL("./route.ts", import.meta.url), "utf8");
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

  it("starts with the two-line SPDX header", () => {
    const lines = source.split("\n");
    expect(lines[0]).toBe("// SPDX-FileCopyrightText: 2026 Raul Kivi");
    expect(lines[1]).toBe("// SPDX-License-Identifier: MIT");
  });

  it("has no import, re-export from another module or require", () => {
    expect(code).not.toMatch(/(^|[^\w.$])import\s*[\s{("'*]/m);
    expect(code).not.toMatch(/(^|[^\w.$])import\s*\(/m);
    expect(code).not.toMatch(/\bfrom\s*["']/);
    expect(code).not.toMatch(/\brequire\s*\(/);
  });

  for (const word of ["window", "location", "history", "localStorage", "URL", "URLSearchParams", "parseInt", "parseFloat"]) {
    it(`does not use ${word}`, () => {
      expect(code).not.toMatch(new RegExp(`\\b${word}\\b`));
    });
  }

  it("uses encodeURIComponent and decodeURIComponent inside try/catch", () => {
    expect(code).toContain("encodeURIComponent");
    expect(code).toContain("decodeURIComponent");
    expect(code).toMatch(/\btry\b/);
    expect(code).toMatch(/\bcatch\b/);
  });
});
