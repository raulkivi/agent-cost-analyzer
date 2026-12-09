// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import {
  comparePeriodSchema,
  costBasisChoiceSchema,
  costBucketSchema,
  costCompareGroupBySchema,
  pricingModeSchema,
} from "@agent-cost-analyzer/domain";
import { FIELD } from "../lib/insights/insights-model.js";
import {
  DASHBOARD_TABS,
  SELECTION_FIELDS,
  defaultTab,
  formatRoute,
  normalizeForHost,
  parseRoute,
  routeCapabilitiesFor,
  type Route,
} from "./route.js";

// The session route with every field at its default, per §9.6.
const S1: Route = {
  kind: "session",
  provider: "vscode",
  sessionId: "s1",
  view: "turns",
  turn: 0,
  inspector: "none",
  pane: "explanation",
  replay: { channel: "session-channel", compare: false },
};

// "Gives X" in the spec tables: format(parse(input)) === X.
const gives = (input: string): string => formatRoute(parseRoute(input));

const dashboardOf = (input: string): Extract<Route, { kind: "dashboard" }> =>
  parseRoute(input) as Extract<Route, { kind: "dashboard" }>;

describe("parseRoute / formatRoute: start and top level", () => {
  it("T1: empty and root hashes are the learn route", () => {
    for (const input of ["", "#", "#/", "/"]) {
      expect(parseRoute(input)).toStrictEqual({ kind: "learn" });
    }
  });

  it("T2: learn formats as #/learn", () => {
    expect(formatRoute({ kind: "learn" })).toBe("#/learn");
  });

  it("T3: unknown top-level segments and wrong case fall back to learn", () => {
    for (const input of ["#/Analyze", "#/unknown/x", "#analyze", "analyze"]) {
      expect(gives(input)).toBe("#/learn");
    }
  });

  it("T4: a path without the # still parses", () => {
    expect(parseRoute("/analyze")).toStrictEqual({ kind: "analyze", provider: "vscode", view: "turns" });
  });

  it("T5: one trailing slash is ignored under analyze", () => {
    expect(gives("#/analyze/")).toBe("#/analyze");
    expect(gives("#/analyze//")).toBe("#/analyze");
  });

  it("T6: an unknown segment under analyze keeps the analyze route", () => {
    expect(gives("#/analyze/foo")).toBe("#/analyze");
  });

  it("T7: analyze/audit is the Tool audit view", () => {
    expect(parseRoute("#/analyze/audit")).toStrictEqual({ kind: "analyze", provider: "vscode", view: "audit" });
  });

  it("T8: parameters the learn route does not use are ignored", () => {
    expect(gives("#/learn?pane=vendors")).toBe("#/learn");
  });
});

describe("parseRoute / formatRoute: sessions and turns", () => {
  it("T9: a bare session path is the default session route", () => {
    expect(parseRoute("#/analyze/session/s1")).toStrictEqual(S1);
  });

  it("T10: a turn is written and parsed back", () => {
    expect(parseRoute("#/analyze/session/s1/turn/3")).toStrictEqual({ ...S1, turn: 3 });
    expect(gives("#/analyze/session/s1/turn/3")).toBe("#/analyze/session/s1/turn/3");
  });

  it("T11: turn 0 is accepted on input and never written", () => {
    expect(parseRoute("#/analyze/session/s1/turn/0")).toStrictEqual(S1);
    expect(gives("#/analyze/session/s1/turn/0")).toBe("#/analyze/session/s1");
  });

  it("T12: malformed or over-range turns give turn 0 and stop parsing there", () => {
    for (const raw of ["1e20", "-1", "1.5", "007", "+3", "0x10", "Infinity", "NaN", "100000", "9".repeat(400), "abc"]) {
      expect(parseRoute(`#/analyze/session/s1/turn/${raw}`)).toStrictEqual(S1);
    }
  });

  it("T13: the largest turn is 99999", () => {
    expect(parseRoute("#/analyze/session/s1/turn/99999")).toStrictEqual({ ...S1, turn: 99999 });
  });

  it("T14: a bad turn stops parsing before the inspector", () => {
    expect(parseRoute("#/analyze/session/s1/turn/abc/inspect")).toStrictEqual(S1);
  });

  it("T15: a segment out of order stops parsing and is never written", () => {
    expect(parseRoute("#/analyze/session/s1/turn/2/audit")).toStrictEqual({ ...S1, turn: 2 });
    expect(gives("#/analyze/session/s1/turn/2/audit")).toBe("#/analyze/session/s1/turn/2");
  });

  it("T16: the fixed session order is audit, turn, inspector", () => {
    const route = parseRoute("#/analyze/session/s1/audit/turn/2/inspect");
    expect(route).toStrictEqual({ ...S1, view: "audit", turn: 2, inspector: "turn" });
    expect(formatRoute(route)).toBe("#/analyze/session/s1/audit/turn/2/inspect");
  });

  it("T17: prompt opens the system-prompt inspector over turn 0", () => {
    expect(parseRoute("#/analyze/session/s1/prompt")).toStrictEqual({ ...S1, inspector: "prompt" });
  });

  it("T18: segments after the inspector are ignored", () => {
    expect(parseRoute("#/analyze/session/s1/inspect/turn/2")).toStrictEqual({ ...S1, inspector: "turn" });
    expect(gives("#/analyze/session/s1/inspect/turn/2")).toBe("#/analyze/session/s1/inspect");
  });

  it("T19: a missing or empty session id gives the parent route", () => {
    for (const input of ["#/analyze/session", "#/analyze/session/", "#/analyze/session//turn/1"]) {
      expect(gives(input)).toBe("#/analyze");
    }
  });

  it("T20: session parameters are read", () => {
    const route = parseRoute("#/analyze/session/s1/turn/2?provider=claude-code&pane=tools") as Extract<
      Route,
      { kind: "session" }
    >;
    expect(route.provider).toBe("claude-code");
    expect(route.pane).toBe("tools");
    expect(route.turn).toBe(2);
  });
});

describe("parseRoute / formatRoute: ids and encoding", () => {
  it("T21: encoded reserved characters in an id round-trip", () => {
    const route = parseRoute("#/analyze/session/a%2Fb%20c%23d%3Fe%25f");
    expect(route).toStrictEqual({ ...S1, sessionId: "a/b c#d?e%f" });
    expect(formatRoute(route)).toBe("#/analyze/session/a%2Fb%20c%23d%3Fe%25f");
  });

  it("T22: lower-case percent-encoding is accepted and upper-cased on output", () => {
    expect(parseRoute("#/analyze/session/a%2fb")).toStrictEqual({ ...S1, sessionId: "a/b" });
    expect(gives("#/analyze/session/a%2fb")).toBe("#/analyze/session/a%2Fb");
  });

  it("T23: bad percent-encoding in a path segment gives the parent route", () => {
    for (const input of ["#/analyze/session/%E0%A4%A", "#/analyze/session/%ZZ", "#/analyze/session/%ED%A0%80"]) {
      expect(gives(input)).toBe("#/analyze");
    }
  });

  it("T24: + is a literal plus, never a space", () => {
    expect(parseRoute("#/analyze/session/a+b")).toStrictEqual({ ...S1, sessionId: "a+b" });
    expect(gives("#/analyze/session/a+b")).toBe("#/analyze/session/a%2Bb");
  });

  it("T25: a non-ASCII id round-trips through percent-encoding", () => {
    const route: Route = { ...S1, sessionId: "Žluť😀" };
    expect(formatRoute(route)).toBe("#/analyze/session/%C5%BDlu%C5%A5%F0%9F%98%80");
    expect(parseRoute(formatRoute(route))).toStrictEqual(route);
  });

  it("T26: a long git-like id is written unchanged after session/", () => {
    const id = "0123456789abcdef__branch__22222222-2222-2222-2222-222222222222";
    expect(formatRoute({ ...S1, sessionId: id })).toBe(`#/analyze/session/${id}`);
    expect(parseRoute(`#/analyze/session/${id}`)).toStrictEqual({ ...S1, sessionId: id });
  });

  it("T27: ids that are path punctuation round-trip", () => {
    for (const id of ["..", ".", "'()*!~", "a,b", "x&y=z"]) {
      expect(parseRoute(formatRoute({ ...S1, sessionId: id }))).toStrictEqual({ ...S1, sessionId: id });
    }
  });

  it("T28: ids at the 512-code-unit bound round-trip", () => {
    for (const id of ["a".repeat(512), "é".repeat(512)]) {
      expect(parseRoute(formatRoute({ ...S1, sessionId: id }))).toStrictEqual({ ...S1, sessionId: id });
    }
  });

  it("T29: an id over the bound gives the parent route", () => {
    expect(gives(`#/analyze/session/${"a".repeat(513)}`)).toBe("#/analyze");
  });

  it("T30: a lone surrogate is replaced with U+FFFD, never thrown on", () => {
    expect(formatRoute({ ...S1, sessionId: "a\uD800b" })).toBe("#/analyze/session/a%EF%BF%BDb");
  });
});

describe("parseRoute / formatRoute: provider and parameters", () => {
  it("T31: the default provider is omitted", () => {
    expect(gives("#/analyze?provider=vscode")).toBe("#/analyze");
  });

  it("T32: malformed providers fall back to vscode", () => {
    for (const provider of ["Claude", "", "a_b", "-x", "a".repeat(65)]) {
      expect(parseRoute(`#/analyze?provider=${provider}`)).toStrictEqual({
        kind: "analyze",
        provider: "vscode",
        view: "turns",
      });
    }
  });

  it("T33: a well-formed unknown provider is kept (a semantic case)", () => {
    expect(parseRoute("#/analyze?provider=foo")).toStrictEqual({ kind: "analyze", provider: "foo", view: "turns" });
  });

  it("T34: the dashboard does not take a provider parameter", () => {
    expect(gives("#/analyze/dashboard?provider=pi-agent")).toBe("#/analyze/dashboard");
  });

  it("T35: the first occurrence of a duplicate parameter wins", () => {
    expect(parseRoute("#/analyze/rollup?range=7&range=90")).toStrictEqual({
      kind: "rollup",
      provider: "vscode",
      range: "7",
    });
  });

  it("T36: an unknown parameter is ignored", () => {
    expect(gives("#/analyze/rollup?foo=1&range=all")).toBe("#/analyze/rollup?range=all");
  });

  it("T37: a parameter without = is ignored", () => {
    expect(parseRoute("#/analyze/session/s1?compare")).toStrictEqual(S1);
  });

  it("T38: the replay model keeps a literal plus and is re-encoded", () => {
    const route = parseRoute("#/analyze/session/s1?replay=a+b") as Extract<Route, { kind: "session" }>;
    expect(route.replay.model).toBe("a+b");
    expect(formatRoute(route)).toBe("#/analyze/session/s1?replay=a%2Bb");
  });

  it("T39: an empty or undecodable replay model is absent", () => {
    expect(parseRoute("#/analyze/session/s1?replay=")).toStrictEqual(S1);
    expect(parseRoute("#/analyze/session/s1?replay=%E0")).toStrictEqual(S1);
  });

  it("T40: compare is 1 for true, 0 for false, anything else the default", () => {
    const compareOf = (raw: string): boolean =>
      (parseRoute(`#/analyze/session/s1?compare=${raw}`) as Extract<Route, { kind: "session" }>).replay.compare;
    expect(compareOf("1")).toBe(true);
    expect(compareOf("0")).toBe(false);
    expect(compareOf("true")).toBe(false);
  });

  it("T41: a value outside its enumeration, or wrong case, gives the default", () => {
    expect(parseRoute("#/analyze/rollup?range=ALL")).toStrictEqual({
      kind: "rollup",
      provider: "vscode",
      range: "30",
    });
  });

  it("T42: session parameters are written in the §3.2 order", () => {
    expect(gives("#/analyze/session/s1?compare=1&pane=tools&provider=claude-code&replay=gpt-5.4-nano")).toBe(
      "#/analyze/session/s1?provider=claude-code&pane=tools&replay=gpt-5.4-nano&compare=1",
    );
  });

  it("T43: rollup parameters follow the §3.2 order (provider before range)", () => {
    expect(gives("#/analyze/rollup?range=all&provider=pi-agent")).toBe("#/analyze/rollup?provider=pi-agent&range=all");
  });
});

describe("parseRoute / formatRoute: dashboard", () => {
  it("T44: overview is accepted on input and never written", () => {
    expect(gives("#/analyze/dashboard/overview")).toBe("#/analyze/dashboard");
  });

  it("T45: an unknown tab gives overview, dashboard-level parameters kept", () => {
    expect(gives("#/analyze/dashboard/nope?range=7&period=this-year")).toBe("#/analyze/dashboard?range=7");
  });

  it("T46: dashboard parameters are written in §3.2 order, not the input order", () => {
    expect(
      gives(
        "#/analyze/dashboard/compare?versus=last-year&f.repository=r1&group=repository&unit=USD&f.project=p1&basis=billed&range=7",
      ),
    ).toBe("#/analyze/dashboard/compare?range=7&basis=billed&unit=USD&group=repository&versus=last-year&f.project=p1&f.repository=r1");
  });

  it("T47: f.<field> parameters follow the SelectionField order, not the input order", () => {
    expect(gives("#/analyze/dashboard?f.session=s&f.date=2026-12-01&f.project=p")).toBe(
      "#/analyze/dashboard?f.project=p&f.date=2026-12-01&f.session=s",
    );
  });

  it("T48: a selection list keeps its chosen order and drops empty and repeated values", () => {
    expect(dashboardOf("#/analyze/dashboard?f.model=b,,a,b").selections).toStrictEqual({ model: ["b", "a"] });
  });

  it("T49: 100 selection values are kept, 101 drop the whole field", () => {
    const hundred = Array.from({ length: 100 }, (_, i) => `v${i}`);
    expect(dashboardOf(`#/analyze/dashboard?f.model=${hundred.join(",")}`).selections).toStrictEqual({
      model: hundred,
    });
    const hundredOne = Array.from({ length: 101 }, (_, i) => `v${i}`);
    expect(dashboardOf(`#/analyze/dashboard?f.model=${hundredOne.join(",")}`).selections).toStrictEqual({});
  });

  it("T50: a selection value containing a comma is written as %2C", () => {
    expect(formatRoute({ kind: "dashboard", range: "30", basis: "preferred", selections: { project: ["a,b"] }, tab: { id: "overview" } })).toBe(
      "#/analyze/dashboard?f.project=a%2Cb",
    );
    expect(dashboardOf("#/analyze/dashboard?f.project=a%2Cb").selections).toStrictEqual({ project: ["a,b"] });
  });

  it("T51: an unknown selection field or an empty list leaves no selections", () => {
    expect(dashboardOf("#/analyze/dashboard?f.color=red").selections).toStrictEqual({});
    expect(dashboardOf("#/analyze/dashboard?f.model=").selections).toStrictEqual({});
  });

  it("T52: a malformed billing project or month gives the defaults (absent)", () => {
    expect(dashboardOf("#/analyze/dashboard/billing?month=2026-13&project=Portal").tab).toStrictEqual({ id: "billing" });
  });

  it("T53: a valid billing project and month are kept", () => {
    expect(dashboardOf("#/analyze/dashboard/billing?project=portal&month=2026-11").tab).toStrictEqual({
      id: "billing",
      project: "portal",
      month: "2026-11",
    });
  });

  it("T54: the project tab does not take bucket or scale", () => {
    expect(gives("#/analyze/dashboard/project?bucket=day")).toBe("#/analyze/dashboard/project");
  });

  it("T55: a cost-over-time parameter equal to its default is omitted", () => {
    expect(gives("#/analyze/dashboard/cost-over-time?bucket=week&scale=own")).toBe(
      "#/analyze/dashboard/cost-over-time?scale=own",
    );
  });

  it("T56: the savings tab carries the Savings filters", () => {
    expect(dashboardOf("#/analyze/dashboard/savings?days=7").tab).toStrictEqual({
      id: "savings",
      savings: { days: 7, pricing: "as-of-use", simulated: false },
    });
  });
});

describe("parseRoute / formatRoute: savings, learn, other kinds, bounds", () => {
  it("T57: savings parameters follow the §3.2 order", () => {
    expect(gives("#/analyze/savings?sim=1&pricing=today&only=pi-agent&days=7")).toBe(
      "#/analyze/savings?pricing=today&days=7&only=pi-agent&sim=1",
    );
  });

  it("T58: a days value outside 7/30/90 gives the default", () => {
    expect(parseRoute("#/analyze/savings?days=14")).toStrictEqual({
      kind: "savings",
      savings: { days: 30, pricing: "as-of-use", simulated: false },
    });
  });

  it("T59: a scenario with a turn and pane round-trips", () => {
    const route = { kind: "scenario", scenarioId: "clear", turn: 2, pane: "vendors" } satisfies Route;
    expect(parseRoute("#/learn/scenario/clear/turn/2?pane=vendors")).toStrictEqual(route);
    expect(formatRoute(route)).toBe("#/learn/scenario/clear/turn/2?pane=vendors");
  });

  it("T60: a pane value the scenario route does not offer gives the default", () => {
    expect(parseRoute("#/learn/scenario/clear?pane=tools")).toStrictEqual({
      kind: "scenario",
      scenarioId: "clear",
      turn: 0,
      pane: "explanation",
    });
  });

  it("T61: a scenario without an id gives the learn route", () => {
    expect(parseRoute("#/learn/scenario")).toStrictEqual({ kind: "learn" });
  });

  it("T62: projects ignores extra segments", () => {
    expect(parseRoute("#/analyze/projects")).toStrictEqual({ kind: "projects" });
    expect(parseRoute("#/analyze/projects/x")).toStrictEqual({ kind: "projects" });
  });

  it("T63: a hash longer than 8192 code units is the learn route, checked first", () => {
    expect(parseRoute(`#/analyze/session/${"a".repeat(99982)}`)).toStrictEqual({ kind: "learn" });
  });

  it("T64: a hash of exactly 8192 code units still parses, the over-long model drops", () => {
    const prefix = "#/analyze/session/s1?replay=";
    expect(parseRoute(prefix + "a".repeat(8192 - prefix.length))).toStrictEqual(S1);
  });

  it("T65: a hash one code unit past the bound is the learn route", () => {
    const prefix = "#/analyze/session/s1?replay=";
    expect(parseRoute(prefix + "a".repeat(8193 - prefix.length))).toStrictEqual({ kind: "learn" });
  });

  it("T66: an all-defaults route formats with no ?", () => {
    const defaultDashboard: Route = {
      kind: "dashboard",
      range: "30",
      basis: "preferred",
      selections: {},
      tab: { id: "overview" },
    };
    const routes: Route[] = [
      { kind: "learn" },
      { kind: "scenario", scenarioId: "s", turn: 0, pane: "explanation" },
      { kind: "analyze", provider: "vscode", view: "turns" },
      S1,
      { kind: "rollup", provider: "vscode", range: "30" },
      defaultDashboard,
      ...DASHBOARD_TABS.filter((id) => id !== "overview").map((id) => ({
        kind: "dashboard" as const,
        range: "30" as const,
        basis: "preferred" as const,
        selections: {},
        tab: defaultTab(id),
      })),
      { kind: "savings", savings: { days: 30, pricing: "as-of-use", simulated: false } },
      { kind: "projects" },
    ];
    for (const route of routes) {
      expect(formatRoute(route)).not.toContain("?");
    }
  });
});

describe("host capability", () => {
  const allFlags = {
    costAnalysis: true,
    projectsAndBilling: true,
    savingsReport: true,
    sessionReplay: true,
    vendorSimulation: true,
  };
  const n1 = routeCapabilitiesFor(allFlags);
  const n2 = routeCapabilitiesFor({ ...allFlags, projectsAndBilling: false });
  const n3 = routeCapabilitiesFor({ ...allFlags, projectsAndBilling: false, savingsReport: false, sessionReplay: false });
  const n4 = routeCapabilitiesFor({
    costAnalysis: false,
    projectsAndBilling: false,
    savingsReport: false,
    sessionReplay: false,
    vendorSimulation: false,
  });

  it("N1: all features on gives every tab and every capability", () => {
    expect(n1.dashboardTabs).toStrictEqual(["overview", "cost-over-time", "compare", "project", "billing", "savings"]);
    expect(n1.savings).toBe("dashboard-tab");
    expect(n1.projectsEditor).toBe(true);
    expect(n1.replay).toBe(true);
    expect(n1.vendorsPane).toBe(true);
  });

  it("N2: the extension with the bundled price book", () => {
    expect(n2.dashboardTabs).toStrictEqual(["overview", "cost-over-time", "compare"]);
    expect(n2.savings).toBe("view");
    expect(n2.projectsEditor).toBe(false);
  });

  it("N3: the extension without the price book", () => {
    expect(n3.savings).toBe("off");
    expect(n3.replay).toBe(false);
  });

  it("N4: no profile gives only Overview", () => {
    expect(n4.dashboardTabs).toStrictEqual(["overview"]);
    expect(n4.savings).toBe("off");
    expect(n4.projectsEditor).toBe(false);
    expect(n4.replay).toBe(false);
    expect(n4.vendorsPane).toBe(false);
  });

  it("N5: the Savings tab appears with projectsAndBilling even without costAnalysis", () => {
    const caps = routeCapabilitiesFor({
      costAnalysis: false,
      projectsAndBilling: true,
      savingsReport: true,
      sessionReplay: false,
      vendorSimulation: false,
    });
    expect(caps.dashboardTabs).toStrictEqual(["overview", "savings"]);
    expect(caps.savings).toBe("dashboard-tab");
  });

  it("N6: a tab the host does not offer becomes overview, dashboard-level parameters kept", () => {
    expect(normalizeForHost(parseRoute("#/analyze/dashboard/billing?range=7&f.project=p"), n2)).toStrictEqual(
      parseRoute("#/analyze/dashboard?range=7&f.project=p"),
    );
  });

  it("N7: a Savings dashboard tab becomes the Savings view when the host has it as a view", () => {
    expect(formatRoute(normalizeForHost(parseRoute("#/analyze/dashboard/savings?range=7&days=7"), n2))).toBe(
      "#/analyze/savings?days=7",
    );
  });

  it("N8: a Savings view link becomes the Savings dashboard tab when the host has it as a tab", () => {
    expect(formatRoute(normalizeForHost(parseRoute("#/analyze/savings?days=7"), n1))).toBe(
      "#/analyze/dashboard/savings?days=7",
    );
  });

  it("N9: with Savings off and no Projects editor, both fall back to the default dashboard", () => {
    expect(formatRoute(normalizeForHost(parseRoute("#/analyze/savings"), n3))).toBe("#/analyze/dashboard");
    expect(formatRoute(normalizeForHost(parseRoute("#/analyze/projects"), n3))).toBe("#/analyze/dashboard");
  });

  it("N10: a session without replay support drops the replay options", () => {
    expect(formatRoute(normalizeForHost(parseRoute("#/analyze/session/s1?replay=m&compare=1"), n3))).toBe(
      "#/analyze/session/s1",
    );
  });

  it("N11: a vendors pane without vendor simulation drops to the explanation pane", () => {
    expect(formatRoute(normalizeForHost(parseRoute("#/learn/scenario/clear?pane=vendors"), n4))).toBe(
      "#/learn/scenario/clear",
    );
  });

  it("N12: with every feature, routes stay unchanged", () => {
    const routes: Route[] = [
      { kind: "learn" },
      { kind: "scenario", scenarioId: "clear", turn: 2, pane: "vendors" },
      { kind: "analyze", provider: "vscode", view: "turns" },
      { kind: "analyze", provider: "claude-code", view: "audit" },
      { kind: "rollup", provider: "pi-agent", range: "all" },
      S1,
      { ...S1, view: "audit", turn: 2, inspector: "turn" },
      { ...S1, inspector: "prompt" },
      {
        ...S1,
        provider: "claude-code",
        pane: "tools",
        replay: { model: "gpt-5.4-nano", channel: "copilot", compare: true },
      },
      { kind: "projects" },
      { kind: "dashboard", range: "30", basis: "preferred", selections: {}, tab: { id: "overview" } },
      {
        kind: "dashboard",
        range: "7",
        basis: "billed",
        selections: { project: ["p1"], repository: ["r1"] },
        tab: { id: "compare", cost: { period: "last-90-days", unit: "AI_CREDITS", pricing: "as-of-use" }, group: "repository", versus: "last-year" },
      },
      {
        kind: "dashboard",
        range: "30",
        basis: "preferred",
        selections: {},
        tab: { id: "cost-over-time", cost: { period: "this-year", unit: "USD", pricing: "today" }, bucket: "month", scale: "own" },
      },
      { kind: "dashboard", range: "30", basis: "preferred", selections: {}, tab: { id: "project", cost: { period: "last-month", unit: "AI_CREDITS", pricing: "as-of-use" } } },
      { kind: "dashboard", range: "30", basis: "preferred", selections: {}, tab: { id: "billing", project: "portal", month: "2026-11" } },
      { kind: "dashboard", range: "30", basis: "preferred", selections: {}, tab: { id: "savings", savings: { days: 7, pricing: "as-of-use", simulated: false } } },
    ];
    for (const route of routes) {
      expect(formatRoute(normalizeForHost(route, n1))).toBe(formatRoute(route));
    }
  });
});

describe("enumeration guard", () => {
  it("keeps the module's lists equal to the domain's and the insights model's", () => {
    expect([...costBasisChoiceSchema.options]).toStrictEqual(["preferred", "billed", "reported", "priced"]);
    expect([...pricingModeSchema.options]).toStrictEqual(["as-of-use", "today"]);
    expect([...costBucketSchema.options]).toStrictEqual(["day", "week", "month"]);
    // CompareGroup adds the derived default "auto" in front of the domain's choices.
    expect(["auto", ...costCompareGroupBySchema.options]).toStrictEqual(["auto", "repository", "project"]);
    expect([...comparePeriodSchema.options]).toStrictEqual(["previous", "last-year"]);
    expect([...Object.values(FIELD)]).toStrictEqual([...SELECTION_FIELDS]);
  });
});