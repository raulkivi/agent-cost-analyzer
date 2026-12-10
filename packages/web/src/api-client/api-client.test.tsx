// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { makeAuditRollup } from "../test-support/audit-fixture.js";
import { nearAnswer } from "../test-support/allowance-fixture.js";
import { sampleInsightsDataset } from "../test-support/insights-fixture.js";
import { comparison } from "../test-support/replay-expectations.js";
import { makeReplay } from "../test-support/replay-fixture.js";
import { makeSavingsReport } from "../test-support/savings-fixture.js";
import { makeTurn } from "../test-support/turn-fixture.js";
import { createApiClient, currentApiClient } from "./api-client.js";
import { ApiClientProvider, useApiClient } from "./api-context.js";
import { resetApiTransport, setApiTransport } from "./current-transport.js";
import { ApiRequestError } from "./api-request-error.js";
import { InMemoryTransport } from "./in-memory-transport.js";
import { AllowanceUnavailable } from "./monthly-allowance.js";

const session: Session = {
  id: "s1",
  mode: "analyze",
  title: "Fix the loader",
  model: "example-model",
  usageDataAvailable: true,
  turns: [makeTurn({ index: 0 })],
  turnCount: 1,
  costAiCredits: { known: false, reason: "not extracted" },
};

describe("createApiClient", () => {
  it("gets a session through the transport's getSession", async () => {
    const transport = new InMemoryTransport({ getSession: session });

    await expect(createApiClient(transport).getSession("s1")).resolves.toEqual(session);
    expect(transport.calls).toEqual([{ method: "getSession", params: { id: "s1" } }]);
  });

  it("gets a scenario on a model through the transport's getScenario, parsed", async () => {
    const transport = new InMemoryTransport({ getScenario: { ...session, mode: "learn" } });

    await expect(createApiClient(transport).getScenario("cache-basics", "claude-sonnet-5.5")).resolves.toMatchObject({ id: "s1", mode: "learn" });
    expect(transport.calls).toEqual([{ method: "getScenario", params: { id: "cache-basics", modelId: "claude-sonnet-5.5" } }]);
  });

  it("rejects a scenario that is not a session", async () => {
    const transport = new InMemoryTransport({ getScenario: { id: 1 } });

    await expect(createApiClient(transport).getScenario("cache-basics")).rejects.toThrow();
  });
});

describe("createApiClient: savings", () => {
  it("gets the savings report through the transport's getSavingsReport, parsed, with the query and signal", async () => {
    const transport = new InMemoryTransport({ getSavingsReport: makeSavingsReport() });
    const signal = new AbortController().signal;

    const report = await createApiClient(transport).getSavingsReport({ since: "2026-10-15", pricing: "today", includeSimulated: true }, signal);

    expect(report.opportunities).toHaveLength(5);
    expect(transport.calls).toEqual([{ method: "getSavingsReport", params: { since: "2026-10-15", pricing: "today", includeSimulated: true } }]);
  });

  it("rejects an answer that is not a savings report", async () => {
    const transport = new InMemoryTransport({ getSavingsReport: { opportunities: "nope" } });

    await expect(createApiClient(transport).getSavingsReport({})).rejects.toThrow();
  });

  it("gets the insights dataset that titles the sessions behind a change, through getInsights", async () => {
    const transport = new InMemoryTransport({ getInsights: sampleInsightsDataset() });

    await createApiClient(transport).getInsights({ since: "2026-10-15", until: "2026-11-13" });

    expect(transport.calls).toEqual([{ method: "getInsights", params: { since: "2026-10-15", until: "2026-11-13" } }]);
  });
});

describe("createApiClient: audit rollup", () => {
  it("gets the cross-session audit through the transport's getAuditRollup, with the query and signal", async () => {
    const transport = new InMemoryTransport({ getAuditRollup: makeAuditRollup() });
    const signal = new AbortController().signal;

    const rollup = await createApiClient(transport).getAuditRollup({ since: "2026-10-15" }, signal);

    expect(rollup.sessionCount).toBeGreaterThan(0);
    expect(transport.calls).toEqual([{ method: "getAuditRollup", params: { since: "2026-10-15" } }]);
  });
});

describe("createApiClient: replay", () => {
  it("gets a replay through the transport's getSessionReplay, parsed, with the session, query and signal", async () => {
    const transport = new InMemoryTransport({ getSessionReplay: makeReplay() });
    const signal = new AbortController().signal;

    const replay = await createApiClient(transport).getSessionReplay("s1", { model: "claude-sonnet-5.5", pricing: "api", provider: "claude-code" }, signal);

    expect(replay.model).toBe("claude-sonnet-5.5");
    expect(transport.calls).toEqual([{ method: "getSessionReplay", params: { sessionId: "s1", model: "claude-sonnet-5.5", pricing: "api", provider: "claude-code" } }]);
  });

  it("rejects an answer that is not a replay", async () => {
    const transport = new InMemoryTransport({ getSessionReplay: { turns: "nope" } });

    await expect(createApiClient(transport).getSessionReplay("s1", { model: "m" })).rejects.toThrow();
  });

  it("compares models through the transport's compareSessionReplay, with the session and query", async () => {
    const transport = new InMemoryTransport({ compareSessionReplay: comparison });

    await createApiClient(transport).compareSessionReplay("s1", { models: ["a", "b"], pricing: "copilot" });

    expect(transport.calls).toEqual([{ method: "compareSessionReplay", params: { sessionId: "s1", models: ["a", "b"], pricing: "copilot" } }]);
  });
});

describe("createApiClient: settings", () => {
  const status = { checkedAt: "2026-08-08T00:00:00.000Z", vscodeUserSettingsPath: "/x", loggingEnabled: true, maxRetainedSessionLogs: 200, minRetainedSessionLogsThreshold: 200, warnings: [] };

  it("gets the config status through the transport's getConfigStatus", async () => {
    const transport = new InMemoryTransport({ getConfigStatus: status });

    await expect(createApiClient(transport).getConfigStatus()).resolves.toEqual(status);
    expect(transport.calls).toEqual([{ method: "getConfigStatus", params: undefined }]);
  });

  it("sets the retention threshold through the transport's setRetentionThreshold", async () => {
    const transport = new InMemoryTransport({ setRetentionThreshold: { ...status, minRetainedSessionLogsThreshold: 300 } });

    await expect(createApiClient(transport).setRetentionThreshold(300)).resolves.toMatchObject({ minRetainedSessionLogsThreshold: 300 });
    expect(transport.calls).toEqual([{ method: "setRetentionThreshold", params: { value: 300 } }]);
  });

  it("subscribes to the host's configChanged event, and to nothing on a transport that pushes none", () => {
    const quiet = createApiClient(new InMemoryTransport({}));
    expect(quiet.onConfigChanged(() => undefined)()).toBeUndefined();

    const pushed: string[] = [];
    const loud = createApiClient({
      call: () => Promise.reject(new Error("unused")),
      onEvent: (name, handler) => {
        pushed.push(name);
        handler(undefined);
        return () => void pushed.push("off");
      },
    });
    const handler = vi.fn();
    loud.onConfigChanged(handler)();

    expect(pushed).toEqual(["configChanged", "off"]);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("gets and sets the monthly allowance through the transport, parsed", async () => {
    const transport = new InMemoryTransport({ getMonthlyAllowance: nearAnswer(), setMonthlyAllowance: nearAnswer() });
    const client = createApiClient(transport);

    await client.getMonthlyAllowance();
    await client.setMonthlyAllowance({ aiCredits: 1000, resetDay: 1, warnAtPercent: 80 });

    expect(transport.calls).toEqual([
      { method: "getMonthlyAllowance", params: undefined },
      { method: "setMonthlyAllowance", params: { settings: { aiCredits: 1000, resetDay: 1, warnAtPercent: 80 } } },
    ]);
  });

  it("turns a 404 of the allowance into AllowanceUnavailable", async () => {
    const transport = new InMemoryTransport({ getMonthlyAllowance: () => Promise.reject(new ApiRequestError("/api/monthly-allowance", 404, "Not found")) });

    await expect(createApiClient(transport).getMonthlyAllowance()).rejects.toBeInstanceOf(AllowanceUnavailable);
  });
});

describe("createApiClient: scenario comparison", () => {
  it("compares a scenario through the transport's compareScenario, parsed, with the model ids", async () => {
    const answer = { scenarioId: "cache-basics", entries: [] };
    const transport = new InMemoryTransport({ compareScenario: answer });

    await expect(createApiClient(transport).compareScenario("cache-basics", ["gpt-6.1-sol"])).resolves.toEqual(answer);
    expect(transport.calls).toEqual([{ method: "compareScenario", params: { id: "cache-basics", modelIds: ["gpt-6.1-sol"] } }]);
  });

  it("rejects an answer that is not a comparison", async () => {
    const transport = new InMemoryTransport({ compareScenario: { entries: "nope" } });

    await expect(createApiClient(transport).compareScenario("cache-basics")).rejects.toThrow();
  });
});

describe("currentApiClient", () => {
  afterEach(resetApiTransport);

  it("calls whichever transport is installed at the time of the call", async () => {
    const first = new InMemoryTransport({ getSession: session });
    const second = new InMemoryTransport({ getSession: { ...session, id: "s2" } });

    setApiTransport(first);
    await currentApiClient.getSession("s1");
    setApiTransport(second);
    await expect(currentApiClient.getSession("s2")).resolves.toMatchObject({ id: "s2" });

    expect(first.calls).toHaveLength(1);
    expect(second.calls).toHaveLength(1);
  });
});

describe("useApiClient", () => {
  it("is the current transport's client without a provider", () => {
    const { result } = renderHook(() => useApiClient());

    expect(result.current).toBe(currentApiClient);
  });

  it("is the provided client inside a provider", () => {
    const client = createApiClient(new InMemoryTransport({}));
    const wrapper = ({ children }: { children: ReactNode }) => <ApiClientProvider client={client}>{children}</ApiClientProvider>;

    const { result } = renderHook(() => useApiClient(), { wrapper });

    expect(result.current).toBe(client);
  });
});
