// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  MAX_HASH_LENGTH,
  SELECTION_FIELDS,
  formatRoute,
  normalizeForHost,
  parseRoute,
  routeCapabilitiesFor,
  type AnalyzePane,
  type ChartScale,
  type CompareGroup,
  type CompareVersus,
  type CostBucket,
  type CostBasis,
  type CostPeriod,
  type CostUnit,
  type DashboardTab,
  type DayRange,
  type Inspector,
  type Pricing,
  type ReplayChannel,
  type ReplayOptions,
  type Route,
  type RouteFeatureFlags,
  type SavingsFilters,
  type SavingsDays,
  type SessionView,
} from "./route.js";

// A valid route (§5) carries well-formed strings: no lone surrogates. The
// binary string arbitrary can produce them, so opaque strings are filtered.
const LONE_SURROGATE_RE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const isWellFormed = (s: string): boolean => !LONE_SURROGATE_RE.test(s);

const opaqueArb = fc.oneof(
  fc.string({ unit: "binary", minLength: 1, maxLength: 40 }).filter(isWellFormed),
  fc.constantFrom("/", "#", "?", "%", "%25", "+", " ", ",", "&", "=", ".", "..", "é", "😀", "a/b?c#d"),
);

const providerArb = fc.stringMatching(/^[a-z0-9][a-z0-9-]{0,20}$/);

// fc.record yields null-prototype objects (fast-check 4); the map rebuilds a
// plain object literal so toStrictEqual's prototype check passes.
const costFiltersArb = fc
  .record({
    period: fc.constantFrom<CostPeriod>("this-month", "last-month", "last-90-days", "this-year"),
    unit: fc.constantFrom<CostUnit>("AI_CREDITS", "USD"),
    pricing: fc.constantFrom<Pricing>("as-of-use", "today"),
  })
  .map((r) => ({ period: r.period, unit: r.unit, pricing: r.pricing }));

const savingsFiltersArb = fc
  .record({
    days: fc.constantFrom<SavingsDays>(7, 30, 90),
    only: fc.option(providerArb, { nil: undefined }),
    pricing: fc.constantFrom<Pricing>("as-of-use", "today"),
    simulated: fc.boolean(),
  })
  .map((r) => {
    const savings: SavingsFilters = { days: r.days, pricing: r.pricing, simulated: r.simulated };
    // Optional fields are absent when unset, never undefined-valued (§2).
    if (r.only !== undefined) {
      savings.only = r.only;
    }
    return savings;
  });

const billingMonthArb = fc.option(
  fc.constantFrom("2025-11", "2026-01", "2026-12"),
  { nil: undefined },
);

const dashboardTabArb: fc.Arbitrary<DashboardTab> = fc.oneof(
  fc.constant<DashboardTab>({ id: "overview" }),
  fc
    .record({
      cost: costFiltersArb,
      bucket: fc.constantFrom<CostBucket>("day", "week", "month"),
      scale: fc.constantFrom<ChartScale>("shared", "own"),
    })
    .map((r): DashboardTab => ({ id: "cost-over-time", cost: r.cost, bucket: r.bucket, scale: r.scale })),
  fc
    .record({
      cost: costFiltersArb,
      group: fc.constantFrom<CompareGroup>("auto", "project", "repository"),
      versus: fc.constantFrom<CompareVersus>("previous", "last-year"),
    })
    .map((r): DashboardTab => ({ id: "compare", cost: r.cost, group: r.group, versus: r.versus })),
  costFiltersArb.map((cost): DashboardTab => ({ id: "project", cost })),
  fc
    .record({ project: fc.option(providerArb, { nil: undefined }), month: billingMonthArb })
    .map((r): DashboardTab => {
      const tab: DashboardTab = { id: "billing" };
      if (r.project !== undefined) {
        tab.project = r.project;
      }
      if (r.month !== undefined) {
        tab.month = r.month;
      }
      return tab;
    }),
  savingsFiltersArb.map((savings): DashboardTab => ({ id: "savings", savings })),
);

// At most 4 selection fields, each with 1 to 5 distinct values (§5).
const selectionsArb = fc
  .uniqueArray(opaqueArb, { minLength: 1, maxLength: 5 })
  .chain((values) =>
    fc.uniqueArray(fc.constantFrom(...SELECTION_FIELDS), { minLength: 0, maxLength: 4 }).map((fields) => {
      const selections: Partial<Record<(typeof SELECTION_FIELDS)[number], readonly string[]>> = {};
      for (const field of fields) {
        selections[field] = values;
      }
      return selections;
    }),
  );

const routeArb = fc.oneof(
  fc.constant<Route>({ kind: "learn" }),
  fc
    .record({
      scenarioId: opaqueArb,
      turn: fc.integer({ min: 0, max: 99999 }),
      pane: fc.constantFrom("explanation", "vendors"),
    })
    .map((r): Route => ({ kind: "scenario", scenarioId: r.scenarioId, turn: r.turn, pane: r.pane })),
  fc
    .record({ provider: providerArb, view: fc.constantFrom<SessionView>("turns", "audit") })
    .map((r): Route => ({ kind: "analyze", provider: r.provider, view: r.view })),
  fc
    .record({
      provider: providerArb,
      sessionId: opaqueArb,
      view: fc.constantFrom<SessionView>("turns", "audit"),
      turn: fc.integer({ min: 0, max: 99999 }),
      inspector: fc.constantFrom<Inspector>("none", "turn", "prompt"),
      pane: fc.constantFrom<AnalyzePane>("explanation", "system-prompt", "tools"),
      model: fc.option(opaqueArb, { nil: undefined }),
      channel: fc.constantFrom<ReplayChannel>("session-channel", "copilot", "api"),
      compare: fc.boolean(),
    })
    .map((r): Route => {
      const replay: ReplayOptions = { channel: r.channel, compare: r.compare };
      if (r.model !== undefined) {
        replay.model = r.model;
      }
      return {
        kind: "session",
        provider: r.provider,
        sessionId: r.sessionId,
        view: r.view,
        turn: r.turn,
        inspector: r.inspector,
        pane: r.pane,
        replay,
      };
    }),
  fc
    .record({ provider: providerArb, range: fc.constantFrom<DayRange>("7", "30", "90", "all") })
    .map((r): Route => ({ kind: "rollup", provider: r.provider, range: r.range })),
  fc
    .record({
      range: fc.constantFrom<DayRange>("7", "30", "90", "all"),
      basis: fc.constantFrom<CostBasis>("preferred", "billed", "reported", "priced"),
      selections: selectionsArb,
      tab: dashboardTabArb,
    })
    .map((r): Route => ({ kind: "dashboard", range: r.range, basis: r.basis, selections: r.selections, tab: r.tab })),
  savingsFiltersArb.map((savings): Route => ({ kind: "savings", savings })),
  fc.constant<Route>({ kind: "projects" }),
);

const featureFlagsArb = fc.record({
  costAnalysis: fc.boolean(),
  projectsAndBilling: fc.boolean(),
  savingsReport: fc.boolean(),
  sessionReplay: fc.boolean(),
  vendorSimulation: fc.boolean(),
}) satisfies fc.Arbitrary<RouteFeatureFlags>;

// Near-grammar strings for the total and canonical laws (§9.7).
const nearGrammarArb = fc.stringMatching(
  /^#\/(learn|analyze)(\/[a-z0-9%._~-]{0,12}){0,6}(\?([a-z.]{1,9}=[A-Za-z0-9%,._+-]{0,10}&?){0,6})?$/,
);

describe("route laws (properties)", () => {
  it("L1: parseRoute(formatRoute(r)) deep-equals r", () => {
    fc.assert(
      fc.property(routeArb, (r) => {
        fc.pre(formatRoute(r).length <= MAX_HASH_LENGTH);
        expect(parseRoute(formatRoute(r))).toStrictEqual(r);
      }),
    );
  });

  it("L2: parseRoute never throws over arbitrary strings", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 300 }), (s) => {
        const route = parseRoute(s);
        expect(["learn", "scenario", "analyze", "session", "rollup", "dashboard", "savings", "projects"]).toContain(route.kind);
      }),
    );
  });

  it("L2: parseRoute never throws over near-grammar strings", () => {
    fc.assert(
      fc.property(nearGrammarArb, (s) => {
        const route = parseRoute(s);
        expect(["learn", "scenario", "analyze", "session", "rollup", "dashboard", "savings", "projects"]).toContain(route.kind);
      }),
    );
  });

  it("L3: formatting a parsed route starts with #/ and re-parsing is a fixed point", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 300 }), (s) => {
        const parsed = parseRoute(s);
        const formatted = formatRoute(parsed);
        expect(formatted.startsWith("#/")).toBe(true);
        expect(parseRoute(formatted)).toStrictEqual(parsed);
      }),
    );
    fc.assert(
      fc.property(nearGrammarArb, (s) => {
        const parsed = parseRoute(s);
        const formatted = formatRoute(parsed);
        expect(formatted.startsWith("#/")).toBe(true);
        expect(parseRoute(formatted)).toStrictEqual(parsed);
      }),
    );
  });

  it("L4: formatting is idempotent through a parse", () => {
    fc.assert(
      fc.property(routeArb, (r) => {
        fc.pre(formatRoute(r).length <= MAX_HASH_LENGTH);
        expect(formatRoute(parseRoute(formatRoute(r)))).toBe(formatRoute(r));
      }),
    );
  });

  it("L5: normalizeForHost is idempotent and its result round-trips", () => {
    fc.assert(
      fc.property(routeArb, featureFlagsArb, (r, flags) => {
        fc.pre(formatRoute(r).length <= MAX_HASH_LENGTH);
        const capabilities = routeCapabilitiesFor(flags);
        const once = normalizeForHost(r, capabilities);
        expect(normalizeForHost(once, capabilities)).toStrictEqual(once);
        expect(parseRoute(formatRoute(once))).toStrictEqual(once);
      }),
    );
  });
});
