// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import * as domain from "./index.js";
import { savingsReportSchema } from "./savings.js";
import { MAX_COMPARED_MODELS, sessionReplayComparisonSchema, sessionReplaySchema } from "./session-replay.js";
import {
  apiMethodSchema,
  apiMethodParamsSchemas,
  apiMethodResultSchemas,
  hostCommandArgsSchemas,
  hostCommandSchema,
  hostEventNameSchema,
  MAX_HOST_COMMAND_TEXT_LENGTH,
  MAX_PERFORMANCE_MARK_TIME_MS,
  performanceMarkNameSchema,
  rpcCancelSchema,
  rpcPerformanceMarkSchema,
  rpcCommandSchema,
  rpcRequestSchema,
  selectSessionPayloadSchema,
  type HostEvent,
  type RpcCommandResponse,
  type RpcResponse,
} from "./rpc.js";

describe("apiMethodSchema", () => {
  it("lists every ApiService method the transports share (vscode-extension.md D2)", () => {
    expect(apiMethodSchema.options).toEqual([
      "listSessions",
      "getSession",
      "getTurnDetail",
      "getSystemPromptText",
      "getConfigStatus",
      "setRetentionThreshold",
      "listLearnScenarios",
      "getLearnScenario",
      "getScenario",
      "compareScenario",
      "listVendorProfiles",
      "getLogProviderStatus",
      "setActiveLogProvider",
      "getSessionAudit",
      "listToolCalls",
      "getAuditRollup",
      "getInsights",
      "getHealth",
      "getProductProfile",
      "getCostTimeSeries",
      "getCostComparison",
      "getProjectCost",
      "getCostVariance",
      "getStatement",
      "issueStatement",
      "getProjects",
      "saveProjects",
      "getRepositoryList",
      "getCostEstimate",
      "getSessionReplay",
      "compareSessionReplay",
      "getSavingsReport",
      "getMonthlyAllowance",
      "setMonthlyAllowance",
    ]);
  });

  it("accepts a known method name", () => {
    expect(apiMethodSchema.parse("getSession")).toBe("getSession");
  });

  it("rejects an unknown method name", () => {
    expect(() => apiMethodSchema.parse("deleteEverything")).toThrow();
  });

  it("is exported from the domain index", () => {
    expect(domain.apiMethodSchema).toBe(apiMethodSchema);
  });
});

describe("apiMethodParamsSchemas (vscode-extension.md §4)", () => {
  it("has a params schema for every method", () => {
    expect(Object.keys(apiMethodParamsSchemas).sort()).toEqual([...apiMethodSchema.options].sort());
  });

  it.each(["getSession", "getSystemPromptText", "getLearnScenario"] as const)("%s requires a non-empty string id", (method) => {
    const schema = apiMethodParamsSchemas[method];

    expect(schema.safeParse({ id: "s1" }).success).toBe(true);
    for (const bad of [{}, { id: 7 }, { id: "" }, { id: null }]) {
      expect(schema.safeParse(bad).success).toBe(false);
    }
  });

  it.each(["getTurnDetail", "getSessionAudit", "listToolCalls"] as const)("%s requires a non-empty string sessionId", (method) => {
    const schema = apiMethodParamsSchemas[method];

    expect(schema.safeParse({ sessionId: "s1", turnIndex: 0 }).success).toBe(true);
    for (const bad of [{ turnIndex: 0 }, { sessionId: 7, turnIndex: 0 }, { sessionId: "", turnIndex: 0 }]) {
      expect(schema.safeParse(bad).success).toBe(false);
    }
  });

  it("leaves the turn index, retention value and provider id to ApiService, which owns those messages", () => {
    expect(apiMethodParamsSchemas.getTurnDetail.safeParse({ sessionId: "s1" }).success).toBe(true);
    expect(apiMethodParamsSchemas.getTurnDetail.safeParse({ sessionId: "s1", turnIndex: "x" }).success).toBe(true);
    expect(apiMethodParamsSchemas.setRetentionThreshold.safeParse({ value: -1 }).success).toBe(true);
    expect(apiMethodParamsSchemas.setRetentionThreshold.safeParse({}).success).toBe(true);
    expect(apiMethodParamsSchemas.setActiveLogProvider.safeParse({ id: 5 }).success).toBe(true);
  });

  it("accepts the tool-call query fields the way the web transport sends them", () => {
    const parsed = apiMethodParamsSchemas.listToolCalls.parse({
      sessionId: "s1",
      status: ["failed", "denied"],
      category: ["timeout"],
      tool: "run_in_terminal",
      kind: [],
      program: "git",
      turn: 3,
      offset: 0,
      limit: 25,
      provider: "vscode",
    });

    expect(parsed).toMatchObject({ sessionId: "s1", status: ["failed", "denied"], turn: 3, limit: 25 });
  });

  // Phase 15 step 15.9: the Dashboard's cost tabs. Shape only; the cost
  // query parser in ApiService owns the value rules and their messages.
  it("accepts the cost queries the way the web transport sends them", () => {
    expect(
      apiMethodParamsSchemas.getCostTimeSeries.safeParse({
        since: "2026-08-09",
        until: "2026-11-06",
        bucket: "week",
        basis: "preferred",
        pricing: "as-of-use",
        currency: "native",
        groupBy: "project",
        ids: ["portal", "billing"],
        provider: "claude-code",
        limit: 200,
      }).success,
    ).toBe(true);
    expect(apiMethodParamsSchemas.getCostTimeSeries.safeParse({}).success).toBe(true);
    expect(
      apiMethodParamsSchemas.getCostComparison.safeParse({ since: "2026-08-09", until: "2026-11-06", groupBy: "project", ids: "portal,billing", comparePeriod: "previous" })
        .success,
    ).toBe(true);
    expect(apiMethodParamsSchemas.getCostTimeSeries.safeParse({ ids: 5 }).success).toBe(false);
    expect(apiMethodParamsSchemas.getCostComparison.safeParse({ bucket: { day: true } }).success).toBe(false);
    // Step 15.10: the Project tab's breakdown and variance.
    expect(apiMethodParamsSchemas.getProjectCost.safeParse({ projectId: "portal", since: "2026-08-09", until: "2026-11-06" }).success).toBe(true);
    expect(apiMethodParamsSchemas.getProjectCost.safeParse({}).success).toBe(false);
    expect(apiMethodParamsSchemas.getCostVariance.safeParse({ groupBy: "project", id: "portal", periodA: "2026-08", periodB: "2026-10", currency: "usd" }).success).toBe(true);
    expect(apiMethodParamsSchemas.getCostVariance.safeParse({ groupBy: "project", periodA: "2026-08", periodB: "2026-10" }).success).toBe(false);
    // Step 15.11: statements; issuing needs both ids.
    expect(apiMethodParamsSchemas.getStatement.safeParse({ projectId: "portal", period: "2026-10" }).success).toBe(true);
    expect(apiMethodParamsSchemas.issueStatement.safeParse({ projectId: "portal", period: "2026-10" }).success).toBe(true);
    expect(apiMethodParamsSchemas.issueStatement.safeParse({ projectId: "portal" }).success).toBe(false);
    // Step 15.12: estimates.
    expect(apiMethodParamsSchemas.getCostEstimate.safeParse({ projectId: "portal", activeDays: 20, historyWeeks: 12 }).success).toBe(true);
    expect(apiMethodParamsSchemas.getCostEstimate.safeParse({ projectId: { x: 1 } }).success).toBe(false);
  });

  // Phase 14 step 14.5: a session replayed on other models (threat-model.md
  // "RPC allow-list growth (Phase 14)"): read-only, the HTTP routes' limits.
  describe("session replay methods", () => {
    const tenModels = Array.from({ length: MAX_COMPARED_MODELS }, (_, i) => `model-${i}`);

    it("getSessionReplay takes a session id, one model, and optional pricing and provider", () => {
      const schema = apiMethodParamsSchemas.getSessionReplay;
      expect(schema.safeParse({ sessionId: "s1", model: "claude-sonnet-5.5" }).success).toBe(true);
      expect(schema.safeParse({ sessionId: "s1", model: "gpt-6.1-sol", pricing: "api", provider: "claude-code" }).success).toBe(true);
      for (const pricing of ["session-channel", "copilot", "api"]) {
        expect(schema.safeParse({ sessionId: "s1", model: "m", pricing }).success).toBe(true);
      }
    });

    it.each([
      [{ model: "m" }],
      [{ sessionId: "", model: "m" }],
      [{ sessionId: 7, model: "m" }],
      [{ sessionId: "s1" }],
      [{ sessionId: "s1", model: "" }],
      [{ sessionId: "s1", model: "m".repeat(101) }],
      [{ sessionId: "s1", model: ["a"] }],
      [{ sessionId: "s1", model: "m", pricing: "cheapest" }],
      [{ sessionId: "s1", model: "m", provider: 5 }],
      [{ sessionId: "s1", model: "m", extra: "x" }],
    ])("getSessionReplay rejects %j", (params) => {
      expect(apiMethodParamsSchemas.getSessionReplay.safeParse(params).success).toBe(false);
    });

    it("compareSessionReplay takes 1 to MAX_COMPARED_MODELS model ids", () => {
      const schema = apiMethodParamsSchemas.compareSessionReplay;
      expect(schema.safeParse({ sessionId: "s1", models: ["a"] }).success).toBe(true);
      expect(schema.safeParse({ sessionId: "s1", models: tenModels, pricing: "copilot", provider: "vscode" }).success).toBe(true);
    });

    it.each([
      [{ models: ["a"] }],
      [{ sessionId: "", models: ["a"] }],
      [{ sessionId: "s1" }],
      [{ sessionId: "s1", models: [] }],
      [{ sessionId: "s1", models: [...tenModels, "model-10"] }],
      [{ sessionId: "s1", models: ["a", ""] }],
      [{ sessionId: "s1", models: ["m".repeat(101)] }],
      [{ sessionId: "s1", models: "a,b" }],
      [{ sessionId: "s1", models: [1] }],
      [{ sessionId: "s1", models: ["a"], pricing: "free" }],
      [{ sessionId: "s1", models: ["a"], extra: true }],
    ])("compareSessionReplay rejects %j", (params) => {
      expect(apiMethodParamsSchemas.compareSessionReplay.safeParse(params).success).toBe(false);
    });

    it("validates their results with the domain replay schemas", () => {
      expect(apiMethodResultSchemas.getSessionReplay).toBe(sessionReplaySchema);
      expect(apiMethodResultSchemas.compareSessionReplay).toBe(sessionReplayComparisonSchema);
    });
  });

  // Phase 16 SR12 (threat-model.md "RPC allow-list growth (Phase 16)"): one
  // read-only method, the savings route's params; no limit can be sent.
  describe("getSavingsReport", () => {
    const schema = apiMethodParamsSchemas.getSavingsReport;

    it("takes an optional window, provider, pricing mode and simulated flag", () => {
      expect(schema.safeParse({}).success).toBe(true);
      expect(schema.safeParse({ since: "2026-10-01", until: "2026-10-31", provider: "vscode", pricing: "today", includeSimulated: true }).success).toBe(true);
      expect(schema.safeParse({ pricing: "as-of-use", includeSimulated: false }).success).toBe(true);
    });

    it.each([
      [{ since: 20261001 }],
      [{ since: "x".repeat(11) }],
      [{ provider: 5 }],
      [{ pricing: "cheapest" }],
      [{ includeSimulated: "yes" }],
      [{ limit: 5000 }],
      [{ extra: "x" }],
    ])("rejects %j", (params) => {
      expect(schema.safeParse(params).success).toBe(false);
    });

    it("validates its result with the domain report schema", () => {
      expect(apiMethodResultSchemas.getSavingsReport).toBe(savingsReportSchema);
    });
  });

  it("accepts range query fields as text or numbers, and absent fields", () => {
    for (const method of ["getAuditRollup", "getInsights"] as const) {
      const schema = apiMethodParamsSchemas[method];
      expect(schema.safeParse({}).success).toBe(true);
      expect(schema.safeParse({ since: "2026-01-01", until: "2026-02-01", limit: 10, provider: "vscode" }).success).toBe(true);
      expect(schema.safeParse({ limit: "10", since: undefined }).success).toBe(true);
    }
  });

  it.each([
    ["getAuditRollup", { since: 5 }],
    ["getAuditRollup", { limit: { n: 1 } }],
    ["getInsights", { until: null }],
    ["getInsights", { provider: ["a"] }],
    ["listToolCalls", { sessionId: "s1", status: [1] }],
    ["listToolCalls", { sessionId: "s1", tool: ["a"] }],
    ["listToolCalls", { sessionId: "s1", turn: null }],
  ] as const)("%s rejects mistyped query field %j", (method, params) => {
    expect(apiMethodParamsSchemas[method].safeParse(params).success).toBe(false);
  });

  it.each(["listSessions", "getConfigStatus", "listLearnScenarios", "getLogProviderStatus", "getHealth", "getProductProfile"] as const)(
    "%s takes no params",
    (method) => {
      expect(apiMethodParamsSchemas[method].safeParse({}).success).toBe(true);
    },
  );

  it("is exported from the domain index", () => {
    expect(domain.apiMethodParamsSchemas).toBe(apiMethodParamsSchemas);
  });
});

describe("rpcRequestSchema, RpcResponse and HostEvent (vscode-extension.md §4)", () => {
  it("accepts a request with a known method and any params", () => {
    expect(rpcRequestSchema.safeParse({ kind: "request", id: "r1", method: "getSession", params: { id: "s" } }).success).toBe(true);
    expect(rpcRequestSchema.safeParse({ kind: "request", id: "r1", method: "getHealth" }).success).toBe(true);
  });

  it.each([
    { kind: "request", method: "getHealth" },
    { kind: "request", id: 1, method: "getHealth" },
    { kind: "request", id: "r1", method: "nope" },
    { kind: "event", name: "configChanged" },
  ])("rejects the malformed request %j", (message) => {
    expect(rpcRequestSchema.safeParse(message).success).toBe(false);
  });

  it("names the host events", () => {
    expect(hostEventNameSchema.options).toEqual(["configChanged", "themeChanged", "selectSession", "openLearn"]);
  });

  it("types a response and an event", () => {
    const ok: RpcResponse = { kind: "response", id: "r1", ok: true, result: 1 };
    const failed: RpcResponse = { kind: "response", id: "r1", ok: false, error: { status: 404, message: "no" } };
    const event: HostEvent = { kind: "event", name: "configChanged" };

    expect([ok.ok, failed.ok, event.name]).toEqual([true, false, "configChanged"]);
  });
});

describe("host commands (vscode-extension.md G8)", () => {
  it("allow-lists exactly the three HostCapabilities commands", () => {
    expect(hostCommandSchema.options).toEqual(["openSetting", "copyToClipboard", "openTextDocument"]);
    expect(Object.keys(hostCommandArgsSchemas).sort()).toEqual([...hostCommandSchema.options].sort());
  });

  it("accepts a command message and rejects malformed ones", () => {
    expect(
      rpcCommandSchema.safeParse({ kind: "command", id: "c1", command: "openSetting", args: { settingId: "a.b" } }).success,
    ).toBe(true);
    for (const bad of [
      { kind: "command", command: "openSetting" },
      { kind: "command", id: 1, command: "openSetting" },
      { kind: "command", id: "c1", command: "runShell" },
      { kind: "request", id: "c1", command: "openSetting" },
    ]) {
      expect(rpcCommandSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("openSetting takes one non-empty setting id", () => {
    const schema = hostCommandArgsSchemas.openSetting;

    expect(schema.safeParse({ settingId: "github.copilot.chat.agentDebugLog.fileLogging.enabled" }).success).toBe(true);
    for (const bad of [{}, { settingId: "" }, { settingId: 7 }, { settingId: ["a"] }]) {
      expect(schema.safeParse(bad).success).toBe(false);
    }
  });

  it("bounds clipboard text and document content at 5 MB of text", () => {
    const atLimit = "x".repeat(MAX_HOST_COMMAND_TEXT_LENGTH);
    const overLimit = `${atLimit}x`;

    expect(MAX_HOST_COMMAND_TEXT_LENGTH).toBe(5 * 1024 * 1024);
    expect(hostCommandArgsSchemas.copyToClipboard.safeParse({ text: atLimit }).success).toBe(true);
    expect(hostCommandArgsSchemas.copyToClipboard.safeParse({ text: overLimit }).success).toBe(false);
    expect(hostCommandArgsSchemas.openTextDocument.safeParse({ content: atLimit, language: "plaintext" }).success).toBe(true);
    expect(hostCommandArgsSchemas.openTextDocument.safeParse({ content: overLimit, language: "plaintext" }).success).toBe(false);
  });

  it("opens documents only in an allow-listed language", () => {
    const schema = hostCommandArgsSchemas.openTextDocument;

    for (const language of ["plaintext", "markdown", "json"]) {
      expect(schema.safeParse({ content: "x", language }).success).toBe(true);
    }
    for (const bad of [{ content: "x" }, { content: "x", language: "html" }, { content: 1, language: "plaintext" }]) {
      expect(schema.safeParse(bad).success).toBe(false);
    }
  });

  it("types a command response: ok, or a status and message", () => {
    const ok: RpcCommandResponse = { kind: "response", id: "c1", ok: true };
    const failed: RpcCommandResponse = { kind: "response", id: "c1", ok: false, error: { status: 400, message: "no" } };

    expect([ok.ok, failed.ok]).toEqual([true, false]);
  });

  it("is exported from the domain index", () => {
    expect(domain.hostCommandSchema).toBeDefined();
    expect(domain.hostCommandSchema).toBe(hostCommandSchema);
    expect(domain.hostCommandArgsSchemas).toBe(hostCommandArgsSchemas);
    expect(domain.rpcCommandSchema).toBe(rpcCommandSchema);
    expect(domain.MAX_HOST_COMMAND_TEXT_LENGTH).toBe(MAX_HOST_COMMAND_TEXT_LENGTH);
  });
});

describe("rpcCancelSchema", () => {
  it("accepts a cancel message for a request id and rejects malformed ones", () => {
    expect(rpcCancelSchema.safeParse({ kind: "cancel", id: "req-1" }).success).toBe(true);
    for (const bad of [{ kind: "cancel" }, { kind: "cancel", id: 1 }, { kind: "request", id: "req-1" }]) {
      expect(rpcCancelSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("is exported from the package entry point", () => {
    expect(domain.rpcCancelSchema).toBeDefined();
    expect(domain.rpcCancelSchema).toBe(rpcCancelSchema);
  });
});

describe("rpcPerformanceMarkSchema (vscode-extension.md §3.5 Performance, step 10.9)", () => {
  it("names only the webview's two timing marks", () => {
    expect(performanceMarkNameSchema.options).toEqual(["first-render", "data-ready"]);
  });

  it("accepts a mark with its time in ms since the page started", () => {
    expect(rpcPerformanceMarkSchema.parse({ kind: "perfMark", name: "first-render", timeMs: 123.4 })).toEqual({
      kind: "perfMark",
      name: "first-render",
      timeMs: 123.4,
    });
    expect(rpcPerformanceMarkSchema.safeParse({ kind: "perfMark", name: "data-ready", timeMs: 0 }).success).toBe(true);
  });

  it("rejects an unknown name, a time that isn't a finite, non-negative, bounded number, and other kinds", () => {
    for (const bad of [
      { kind: "perfMark", name: "interaction", timeMs: 1 },
      { kind: "perfMark", name: "first-render" },
      { kind: "perfMark", name: "first-render", timeMs: "1" },
      { kind: "perfMark", name: "first-render", timeMs: -1 },
      { kind: "perfMark", name: "first-render", timeMs: Number.NaN },
      { kind: "perfMark", name: "first-render", timeMs: Number.POSITIVE_INFINITY },
      { kind: "perfMark", name: "first-render", timeMs: MAX_PERFORMANCE_MARK_TIME_MS + 1 },
      { kind: "request", name: "first-render", timeMs: 1 },
    ]) {
      expect(rpcPerformanceMarkSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("is exported from the package entry point", () => {
    expect(domain.rpcPerformanceMarkSchema).toBe(rpcPerformanceMarkSchema);
    expect(domain.performanceMarkNameSchema).toBe(performanceMarkNameSchema);
    expect(domain.MAX_PERFORMANCE_MARK_TIME_MS).toBe(MAX_PERFORMANCE_MARK_TIME_MS);
  });
});

describe("selectSessionPayloadSchema", () => {
  it("accepts a session id alone, or with a right tab, a center view and the advice dialog", () => {
    expect(selectSessionPayloadSchema.safeParse({ sessionId: "s1" }).success).toBe(true);
    expect(
      selectSessionPayloadSchema.safeParse({ sessionId: "s1", tab: "tools", view: "session-audit", adviceDialog: true }).success,
    ).toBe(true);
  });

  it("rejects an empty id, an unknown tab or view, and a non-object", () => {
    for (const bad of [
      { sessionId: "" },
      {},
      { sessionId: "s1", tab: "settings" },
      { sessionId: "s1", view: "dashboard" },
      { sessionId: "s1", adviceDialog: "yes" },
      { sessionId: "s1", mode: "dashboard" },
      "s1",
      null,
    ]) {
      expect(selectSessionPayloadSchema.safeParse(bad).success).toBe(false);
    }
  });

  // Step 10.12: the sidebar's Learn view opens scenarios the same way.
  it("accepts a mode, learn for a Learn scenario and analyze (the default) for a session", () => {
    expect(selectSessionPayloadSchema.safeParse({ sessionId: "cache-basics", mode: "learn" }).success).toBe(true);
    expect(selectSessionPayloadSchema.safeParse({ sessionId: "s1", mode: "analyze" }).success).toBe(true);
  });

  it("is exported from the domain index", () => {
    expect(domain.selectSessionPayloadSchema).toBe(selectSessionPayloadSchema);
  });
});
