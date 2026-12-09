// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// The app's route model: a pure, framework-free module beside the feature
// folders (state/ holds hooks and storage adapters with I/O). It imports
// nothing — no React, no domain package, no browser globals — so every law
// about it is testable without a host. The shell turns a product profile into
// RouteCapabilities with routeCapabilitiesFor and corrects routes with
// normalizeForHost; this module never reads the host itself.

// §2 types.

export type LearnPane = "explanation" | "vendors";
export type AnalyzePane = "explanation" | "system-prompt" | "tools";
export type SessionView = "turns" | "audit";
export type Inspector = "none" | "turn" | "prompt";
export type ReplayChannel = "session-channel" | "copilot" | "api";
export type DayRange = "7" | "30" | "90" | "all";
export type CostBasis = "preferred" | "billed" | "reported" | "priced";
export type CostPeriod = "this-month" | "last-month" | "last-90-days" | "this-year";
export type CostUnit = "AI_CREDITS" | "USD";
export type Pricing = "as-of-use" | "today";
export type CostBucket = "day" | "week" | "month";
export type ChartScale = "shared" | "own";
export type CompareGroup = "auto" | "project" | "repository";
export type CompareVersus = "previous" | "last-year";
export type SavingsDays = 7 | 30 | 90;
export type DashboardTabId = "overview" | "cost-over-time" | "compare" | "project" | "billing" | "savings";
export type SelectionField =
  | "project" | "repository" | "vendor" | "channel" | "costBasis"
  | "provider" | "date" | "hour" | "session"
  | "model" | "trigger" | "usage"
  | "tool" | "toolKind" | "program" | "outcome" | "failureCategory"
  | "findingKind" | "severity" | "findingCategory";
// Each present field has 1 to 100 distinct values, in the order chosen.
export type Selections = Readonly<Partial<Record<SelectionField, readonly string[]>>>;

export interface CostFilters { period: CostPeriod; unit: CostUnit; pricing: Pricing }
export interface SavingsFilters { days: SavingsDays; only?: string; pricing: Pricing; simulated: boolean }
export interface ReplayOptions { model?: string; channel: ReplayChannel; compare: boolean }

export type DashboardTab =
  | { id: "overview" }
  | { id: "cost-over-time"; cost: CostFilters; bucket: CostBucket; scale: ChartScale }
  | { id: "compare"; cost: CostFilters; group: CompareGroup; versus: CompareVersus }
  | { id: "project"; cost: CostFilters }
  | { id: "billing"; project?: string; month?: string }
  | { id: "savings"; savings: SavingsFilters };

export type Route =
  | { kind: "learn" }
  | { kind: "scenario"; scenarioId: string; turn: number; pane: LearnPane }
  | { kind: "analyze"; provider: string; view: SessionView }
  | {
      kind: "session";
      provider: string;
      sessionId: string;
      view: SessionView;
      turn: number;
      inspector: Inspector;
      pane: AnalyzePane;
      replay: ReplayOptions;
    }
  | { kind: "rollup"; provider: string; range: DayRange }
  | { kind: "dashboard"; range: DayRange; basis: CostBasis; selections: Selections; tab: DashboardTab }
  | { kind: "savings"; savings: SavingsFilters }
  | { kind: "projects" };

// §6 host capability.

export interface RouteFeatureFlags {
  costAnalysis: boolean;
  projectsAndBilling: boolean;
  savingsReport: boolean;
  sessionReplay: boolean;
  vendorSimulation: boolean;
}
export interface RouteCapabilities {
  dashboardTabs: readonly DashboardTabId[]; // display order, always starts with "overview"
  savings: "dashboard-tab" | "view" | "off";
  projectsEditor: boolean;
  replay: boolean;
  vendorsPane: boolean;
}

// §9.3 constants.

export const DEFAULT_PROVIDER = "vscode";
export const MAX_HASH_LENGTH = 8192;
export const MAX_ID_LENGTH = 512;
export const MAX_TURN = 99999;
export const MAX_SELECTION_VALUES = 100;

export const SELECTION_FIELDS: readonly SelectionField[] = [
  "project", "repository", "vendor", "channel", "costBasis",
  "provider", "date", "hour", "session",
  "model", "trigger", "usage",
  "tool", "toolKind", "program", "outcome", "failureCategory",
  "findingKind", "severity", "findingCategory",
];

export const DASHBOARD_TABS: readonly DashboardTabId[] = [
  "overview", "cost-over-time", "compare", "project", "billing", "savings",
];

export const DEFAULT_ROUTE: Route = { kind: "learn" };

const DEFAULT_COST_FILTERS: CostFilters = { period: "last-90-days", unit: "AI_CREDITS", pricing: "as-of-use" };
const DEFAULT_SAVINGS_FILTERS: SavingsFilters = { days: 30, pricing: "as-of-use", simulated: false };

export function defaultTab(id: DashboardTabId): DashboardTab {
  switch (id) {
    case "cost-over-time":
      return { id, cost: { ...DEFAULT_COST_FILTERS }, bucket: "week", scale: "shared" };
    case "compare":
      return { id, cost: { ...DEFAULT_COST_FILTERS }, group: "auto", versus: "previous" };
    case "project":
      return { id, cost: { ...DEFAULT_COST_FILTERS } };
    case "billing":
      return { id };
    case "savings":
      return { id, savings: { ...DEFAULT_SAVINGS_FILTERS } };
    case "overview":
      return { id };
  }
}

// Patterns. Length checks run before the regular expression or any conversion,
// so no regex is ever handed an unbounded string.
const MAX_PROVIDER_LENGTH = 64; // the pattern's own bound, checked first
const MAX_MONTH_LENGTH = 7;
const MAX_TURN_DIGITS = 5;
const PROVIDER_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MONTH_RE = /^[0-9]{4}-(0[1-9]|1[0-2])$/;
// 1 to 99999 with no leading zero and no sign; "0" is accepted on input.
const TURN_RE = /^(0|[1-9][0-9]{0,4})$/;
// Lone surrogates only; a well-formed surrogate pair is left alone.
const LONE_SURROGATE_RE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

const SCENARIO_PANES: readonly LearnPane[] = ["explanation", "vendors"];
const SESSION_PANES: readonly AnalyzePane[] = ["explanation", "system-prompt", "tools"];
const CHANNELS: readonly ReplayChannel[] = ["session-channel", "copilot", "api"];
const RANGES: readonly DayRange[] = ["7", "30", "90", "all"];
const BASES: readonly CostBasis[] = ["preferred", "billed", "reported", "priced"];
const PERIODS: readonly CostPeriod[] = ["this-month", "last-month", "last-90-days", "this-year"];
const BUCKETS: readonly CostBucket[] = ["day", "week", "month"];
const SCALES: readonly ChartScale[] = ["shared", "own"];
const UNITS: readonly CostUnit[] = ["AI_CREDITS", "USD"];
const PRICINGS: readonly Pricing[] = ["as-of-use", "today"];
const GROUPS: readonly CompareGroup[] = ["auto", "project", "repository"];
const VERSUSES: readonly CompareVersus[] = ["previous", "last-year"];

function decodeOpaque(raw: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // A throw from decodeURIComponent means "invalid", per §9.2.
    return null;
  }
  if (decoded.length === 0 || decoded.length > MAX_ID_LENGTH) {
    return null;
  }
  return decoded;
}

function isProviderId(raw: string): boolean {
  return raw.length <= MAX_PROVIDER_LENGTH && PROVIDER_RE.test(raw);
}

function isMonth(raw: string): boolean {
  return raw.length === MAX_MONTH_LENGTH && MONTH_RE.test(raw);
}

// The length and pattern checks come before Number(...); parseInt and
// parseFloat are never used (§9.2).
function parseTurn(raw: string | undefined): number | null {
  if (raw === undefined || raw.length > MAX_TURN_DIGITS || !TURN_RE.test(raw)) {
    return null;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0 || value > MAX_TURN) {
    return null;
  }
  return value;
}

function enumParam<T extends string>(params: Map<string, string>, name: string, allowed: readonly T[], fallback: T): T {
  const raw = params.get(name);
  if (raw !== undefined && (allowed as readonly string[]).includes(raw)) {
    return raw as T;
  }
  return fallback;
}

function boolParam(raw: string | undefined, fallback: boolean): boolean {
  if (raw === "1") {
    return true;
  }
  if (raw === "0") {
    return false;
  }
  return fallback;
}

function parseDays(raw: string | undefined, fallback: SavingsDays): SavingsDays {
  if (raw === "7" || raw === "30" || raw === "90") {
    return Number(raw) as SavingsDays;
  }
  return fallback;
}

// A selection list: split on a literal "," before each value is decoded, so a
// value containing "," arrives as %2C (§3.2). The item-count check runs before
// any decoding; invalid, repeated and empty-list cases drop per §4.1.
function parseSelectionValues(raw: string): readonly string[] | null {
  const items = raw.split(",");
  if (items.length > MAX_SELECTION_VALUES) {
    return null;
  }
  const seen = new Set<string>();
  const values: string[] = [];
  for (const item of items) {
    const value = decodeOpaque(item);
    if (value === null || seen.has(value)) {
      continue;
    }
    seen.add(value);
    values.push(value);
  }
  return values.length === 0 ? null : values;
}

// Parameter names are compared literally and never decoded (§3.2).
function parseQuery(queryPart: string): Map<string, string> {
  const params = new Map<string, string>();
  for (const piece of queryPart.split("&")) {
    if (piece === "") {
      continue;
    }
    const eq = piece.indexOf("=");
    if (eq === -1) {
      continue;
    }
    const name = piece.slice(0, eq);
    // The first occurrence wins (§4.1); a Map's set() would give the last.
    if (!params.has(name)) {
      params.set(name, piece.slice(eq + 1));
    }
  }
  return params;
}

function analyzeRoute(view: SessionView): Route {
  return { kind: "analyze", provider: DEFAULT_PROVIDER, view };
}

function sessionRoute(sessionId: string, view: SessionView, turn: number, inspector: Inspector): Route {
  return {
    kind: "session",
    provider: DEFAULT_PROVIDER,
    sessionId,
    view,
    turn,
    inspector,
    pane: "explanation",
    replay: { channel: "session-channel", compare: false },
  };
}

function defaultDashboardRoute(): Route {
  return { kind: "dashboard", range: "30", basis: "preferred", selections: {}, tab: { id: "overview" } };
}

function walkLearn(segments: readonly string[]): Route {
  if (segments.length === 1 || segments[1] !== "scenario") {
    return { kind: "learn" };
  }
  const raw = segments[2];
  const scenarioId = raw === undefined ? null : decodeOpaque(raw);
  if (scenarioId === null) {
    // A missing or empty id gives the parent route.
    return { kind: "learn" };
  }
  let turn = 0;
  if (segments.length >= 4) {
    if (segments[3] !== "turn") {
      return { kind: "scenario", scenarioId, turn: 0, pane: "explanation" };
    }
    const parsed = parseTurn(segments[4]);
    if (parsed === null) {
      // A bad turn gives turn 0 and parsing stops there (§4.1).
      return { kind: "scenario", scenarioId, turn: 0, pane: "explanation" };
    }
    turn = parsed;
  }
  return { kind: "scenario", scenarioId, turn, pane: "explanation" };
}

function walkSession(segments: readonly string[]): Route {
  const raw = segments[2];
  const sessionId = raw === undefined ? null : decodeOpaque(raw);
  if (sessionId === null) {
    return analyzeRoute("turns");
  }
  // The session order is fixed: id, then audit, then turn/<n>, then the
  // inspector. An out-of-order segment stops parsing and is kept (§4.1).
  let view: SessionView = "turns";
  let index = 3;
  if (segments[index] === "audit") {
    view = "audit";
    index += 1;
  }
  let turn = 0;
  if (segments[index] === "turn") {
    const parsed = parseTurn(segments[index + 1]);
    if (parsed === null) {
      return sessionRoute(sessionId, view, 0, "none");
    }
    turn = parsed;
    index += 2;
  }
  let inspector: Inspector = "none";
  if (segments[index] === "inspect") {
    inspector = "turn";
  } else if (segments[index] === "prompt") {
    inspector = "prompt";
  }
  // Anything after the inspector is not part of the grammar; stop here.
  return sessionRoute(sessionId, view, turn, inspector);
}

function walkDashboard(segments: readonly string[]): Route {
  let tabId: DashboardTabId = "overview";
  const raw = segments[2];
  if (raw !== undefined && raw !== "" && raw !== "overview") {
    // An unknown tab gives overview with the dashboard-level parameters kept.
    if ((DASHBOARD_TABS as readonly string[]).includes(raw)) {
      tabId = raw as DashboardTabId;
    }
  }
  return { kind: "dashboard", range: "30", basis: "preferred", selections: {}, tab: defaultTab(tabId) };
}

function walkAnalyze(segments: readonly string[]): Route {
  if (segments.length === 1) {
    return analyzeRoute("turns");
  }
  switch (segments[1]) {
    case "audit":
      return analyzeRoute("audit");
    case "session":
      return walkSession(segments);
    case "rollup":
      return { kind: "rollup", provider: DEFAULT_PROVIDER, range: "30" };
    case "dashboard":
      return walkDashboard(segments);
    case "savings":
      return { kind: "savings", savings: { ...DEFAULT_SAVINGS_FILTERS } };
    case "projects":
      return { kind: "projects" };
    default:
      // An unknown segment under analyze gives the analyze route (§4.1).
      return analyzeRoute("turns");
  }
}

function parseSelections(params: Map<string, string>): Selections {
  const selections: Partial<Record<SelectionField, readonly string[]>> = {};
  for (const field of SELECTION_FIELDS) {
    const raw = params.get(`f.${field}`);
    if (raw === undefined) {
      continue;
    }
    const values = parseSelectionValues(raw);
    if (values !== null) {
      selections[field] = values;
    }
  }
  return selections;
}

function costFiltersFrom(params: Map<string, string>): CostFilters {
  return {
    period: enumParam(params, "period", PERIODS, "last-90-days"),
    unit: enumParam(params, "unit", UNITS, "AI_CREDITS"),
    pricing: enumParam(params, "pricing", PRICINGS, "as-of-use"),
  };
}

function savingsFiltersFrom(params: Map<string, string>): SavingsFilters {
  const savings: SavingsFilters = {
    days: parseDays(params.get("days"), 30),
    pricing: enumParam(params, "pricing", PRICINGS, "as-of-use"),
    simulated: boolParam(params.get("sim"), false),
  };
  // "only" is absent when unset, never present with undefined (§2).
  const only = params.get("only");
  if (only !== undefined && isProviderId(only)) {
    savings.only = only;
  }
  return savings;
}

function applyParams(route: Route, params: Map<string, string>): Route {
  switch (route.kind) {
    case "learn":
      return route;
    case "scenario": {
      const pane = enumParam(params, "pane", SCENARIO_PANES, "explanation");
      return pane === route.pane ? route : { ...route, pane };
    }
    case "analyze": {
      const raw = params.get("provider");
      const provider = raw !== undefined && isProviderId(raw) ? raw : DEFAULT_PROVIDER;
      return { kind: "analyze", provider, view: route.view };
    }
    case "session": {
      const raw = params.get("provider");
      const provider = raw !== undefined && isProviderId(raw) ? raw : DEFAULT_PROVIDER;
      const pane = enumParam(params, "pane", SESSION_PANES, "explanation");
      const replayRaw = params.get("replay");
      const model = replayRaw === undefined ? null : decodeOpaque(replayRaw);
      const channel = enumParam(params, "channel", CHANNELS, "session-channel");
      const compare = boolParam(params.get("compare"), false);
      const replay: ReplayOptions = { channel, compare };
      if (model !== null) {
        replay.model = model;
      }
      return {
        kind: "session",
        provider,
        sessionId: route.sessionId,
        view: route.view,
        turn: route.turn,
        inspector: route.inspector,
        pane,
        replay,
      };
    }
    case "rollup": {
      const raw = params.get("provider");
      const provider = raw !== undefined && isProviderId(raw) ? raw : DEFAULT_PROVIDER;
      return { kind: "rollup", provider, range: enumParam(params, "range", RANGES, "30") };
    }
    case "savings":
      return { kind: "savings", savings: savingsFiltersFrom(params) };
    case "dashboard": {
      const range = enumParam(params, "range", RANGES, "30");
      const basis = enumParam(params, "basis", BASES, "preferred");
      const selections = parseSelections(params);
      let tab = route.tab;
      switch (route.tab.id) {
        case "cost-over-time":
          tab = {
            id: "cost-over-time",
            cost: costFiltersFrom(params),
            bucket: enumParam(params, "bucket", BUCKETS, "week"),
            scale: enumParam(params, "scale", SCALES, "shared"),
          };
          break;
        case "compare":
          tab = {
            id: "compare",
            cost: costFiltersFrom(params),
            group: enumParam(params, "group", GROUPS, "auto"),
            versus: enumParam(params, "versus", VERSUSES, "previous"),
          };
          break;
        case "project":
          tab = { id: "project", cost: costFiltersFrom(params) };
          break;
        case "billing": {
          const next: DashboardTab = { id: "billing" };
          const project = params.get("project");
          if (project !== undefined && isProviderId(project)) {
            next.project = project;
          }
          const month = params.get("month");
          if (month !== undefined && isMonth(month)) {
            next.month = month;
          }
          tab = next;
          break;
        }
        case "savings":
          tab = { id: "savings", savings: savingsFiltersFrom(params) };
          break;
        case "overview":
          break;
      }
      return { kind: "dashboard", range, basis, selections, tab };
    }
    case "projects":
      return route;
  }
}

export function parseRoute(hash: string): Route {
  // The length bound is checked before anything else (§4.1).
  if (hash.length > MAX_HASH_LENGTH) {
    return { kind: "learn" };
  }
  const withoutHash = hash.startsWith("#") ? hash.slice(1) : hash;
  const question = withoutHash.indexOf("?");
  const pathPart = question === -1 ? withoutHash : withoutHash.slice(0, question);
  const queryPart = question === -1 ? "" : withoutHash.slice(question + 1);
  if (pathPart === "" || pathPart === "/") {
    return { kind: "learn" };
  }
  if (!pathPart.startsWith("/")) {
    return { kind: "learn" };
  }
  let segments = pathPart.slice(1).split("/");
  // One trailing "/" is ignored; ".." is a valid id because hash routes are
  // never normalized for "." and "..".
  if (segments.length >= 2 && segments[segments.length - 1] === "") {
    segments = segments.slice(0, -1);
  }
  const params = parseQuery(queryPart);
  const route = segments[0] === "learn" ? walkLearn(segments) : segments[0] === "analyze" ? walkAnalyze(segments) : { kind: "learn" } satisfies Route;
  return applyParams(route, params);
}

function encodeOpaque(value: string): string {
  // Lone surrogates become U+FFFD before encoding, so formatRoute never
  // throws (§9.5).
  return encodeURIComponent(value.replace(LONE_SURROGATE_RE, "\uFFFD"));
}

export function formatRoute(route: Route): string {
  let path = "#/learn";
  const params: string[] = [];
  const addParam = (name: string, value: string): void => {
    params.push(`${name}=${value}`);
  };
  // The §3.2 ordering helpers, used by the cost tabs.
  const addPeriod = (cost: CostFilters): void => {
    if (cost.period !== "last-90-days") {
      addParam("period", cost.period);
    }
  };
  const addUnitAndPricing = (cost: CostFilters): void => {
    if (cost.unit !== "AI_CREDITS") {
      addParam("unit", cost.unit);
    }
    if (cost.pricing !== "as-of-use") {
      addParam("pricing", cost.pricing);
    }
  };
  const addSavingsParams = (savings: SavingsFilters): void => {
    if (savings.pricing !== "as-of-use") {
      addParam("pricing", savings.pricing);
    }
    if (savings.days !== 30) {
      addParam("days", String(savings.days));
    }
    if (savings.only !== undefined) {
      addParam("only", savings.only);
    }
    if (savings.simulated) {
      addParam("sim", "1");
    }
  };

  switch (route.kind) {
    case "learn":
      break;
    case "scenario": {
      path = `#/learn/scenario/${encodeOpaque(route.scenarioId)}`;
      // Turn 0 is never written (§3.1).
      if (route.turn !== 0) {
        path += `/turn/${route.turn}`;
      }
      if (route.pane !== "explanation") {
        addParam("pane", route.pane);
      }
      break;
    }
    case "analyze": {
      path = route.view === "audit" ? "#/analyze/audit" : "#/analyze";
      if (route.provider !== DEFAULT_PROVIDER) {
        addParam("provider", route.provider);
      }
      break;
    }
    case "session": {
      path = `#/analyze/session/${encodeOpaque(route.sessionId)}`;
      if (route.view === "audit") {
        path += "/audit";
      }
      if (route.turn !== 0) {
        path += `/turn/${route.turn}`;
      }
      if (route.inspector === "turn") {
        path += "/inspect";
      } else if (route.inspector === "prompt") {
        path += "/prompt";
      }
      if (route.provider !== DEFAULT_PROVIDER) {
        addParam("provider", route.provider);
      }
      if (route.pane !== "explanation") {
        addParam("pane", route.pane);
      }
      if (route.replay.model !== undefined) {
        addParam("replay", encodeOpaque(route.replay.model));
      }
      if (route.replay.channel !== "session-channel") {
        addParam("channel", route.replay.channel);
      }
      if (route.replay.compare) {
        addParam("compare", "1");
      }
      break;
    }
    case "rollup": {
      path = "#/analyze/rollup";
      if (route.provider !== DEFAULT_PROVIDER) {
        addParam("provider", route.provider);
      }
      if (route.range !== "30") {
        addParam("range", route.range);
      }
      break;
    }
    case "dashboard": {
      // Overview is accepted on input and never written (§3.1).
      path = route.tab.id === "overview" ? "#/analyze/dashboard" : `#/analyze/dashboard/${route.tab.id}`;
      if (route.range !== "30") {
        addParam("range", route.range);
      }
      if (route.basis !== "preferred") {
        addParam("basis", route.basis);
      }
      switch (route.tab.id) {
        case "cost-over-time":
          addPeriod(route.tab.cost);
          if (route.tab.bucket !== "week") {
            addParam("bucket", route.tab.bucket);
          }
          if (route.tab.scale !== "shared") {
            addParam("scale", route.tab.scale);
          }
          addUnitAndPricing(route.tab.cost);
          break;
        case "compare":
          addPeriod(route.tab.cost);
          addUnitAndPricing(route.tab.cost);
          if (route.tab.group !== "auto") {
            addParam("group", route.tab.group);
          }
          if (route.tab.versus !== "previous") {
            addParam("versus", route.tab.versus);
          }
          break;
        case "project":
          addPeriod(route.tab.cost);
          addUnitAndPricing(route.tab.cost);
          break;
        case "billing":
          if (route.tab.project !== undefined) {
            addParam("project", route.tab.project);
          }
          if (route.tab.month !== undefined) {
            addParam("month", route.tab.month);
          }
          break;
        case "savings":
          addSavingsParams(route.tab.savings);
          break;
        case "overview":
          break;
      }
      // f.<field> parameters in the SelectionField order, values encoded and
      // joined with a literal "," (§9.5).
      for (const field of SELECTION_FIELDS) {
        const values = route.selections[field];
        if (values === undefined || values.length === 0) {
          continue;
        }
        addParam(`f.${field}`, values.map(encodeOpaque).join(","));
      }
      break;
    }
    case "savings": {
      path = "#/analyze/savings";
      addSavingsParams(route.savings);
      break;
    }
    case "projects":
      path = "#/analyze/projects";
      break;
  }
  // "?" is written only when at least one parameter is written (§3.2).
  return params.length === 0 ? path : `${path}?${params.join("&")}`;
}

// Mirrors today's code (InsightsDashboard.tsx:105-111, App.tsx:413-415,
// App.tsx:630); the shell feeds the product profile in, the module never
// reads the host.
export function routeCapabilitiesFor(flags: RouteFeatureFlags): RouteCapabilities {
  const dashboardTabs: DashboardTabId[] = ["overview"];
  if (flags.costAnalysis) {
    dashboardTabs.push("cost-over-time", "compare");
    if (flags.projectsAndBilling) {
      dashboardTabs.push("project", "billing");
    }
  }
  // The Savings tab follows projectsAndBilling regardless of costAnalysis:
  // the product table (§6) shows Overview + Savings for a host with only the
  // projects and billing features.
  if (flags.savingsReport && flags.projectsAndBilling) {
    dashboardTabs.push("savings");
  }
  return {
    dashboardTabs,
    savings:
      flags.savingsReport && flags.projectsAndBilling
        ? "dashboard-tab"
        : flags.savingsReport
          ? "view"
          : "off",
    projectsEditor: flags.projectsAndBilling,
    replay: flags.sessionReplay,
    vendorsPane: flags.vendorSimulation,
  };
}

export function normalizeForHost(route: Route, capabilities: RouteCapabilities): Route {
  switch (route.kind) {
    case "savings": {
      if (capabilities.savings === "view") {
        return route;
      }
      if (capabilities.savings === "dashboard-tab") {
        // A portable savings link: the same filters on the dashboard tab.
        return { kind: "dashboard", range: "30", basis: "preferred", selections: {}, tab: { id: "savings", savings: { ...route.savings } } };
      }
      return defaultDashboardRoute();
    }
    case "dashboard": {
      if (route.tab.id === "savings" && !capabilities.dashboardTabs.includes("savings")) {
        if (capabilities.savings === "view") {
          return { kind: "savings", savings: { ...route.tab.savings } };
        }
        return { ...route, tab: { id: "overview" } };
      }
      if (route.tab.id !== "overview" && !capabilities.dashboardTabs.includes(route.tab.id)) {
        // Range, basis and selections are kept (§6 rule 3).
        return { ...route, tab: { id: "overview" } };
      }
      return route;
    }
    case "projects":
      return capabilities.projectsEditor ? route : defaultDashboardRoute();
    case "session":
      // Without replay support the replay options fall back to Off.
      if (!capabilities.replay) {
        return { ...route, replay: { channel: "session-channel", compare: false } };
      }
      return route;
    case "scenario":
      if (route.pane === "vendors" && !capabilities.vendorsPane) {
        return { ...route, pane: "explanation" };
      }
      return route;
    default:
      return route;
  }
}