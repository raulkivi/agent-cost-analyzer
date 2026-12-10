// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { makeAuditRollup } from "../test-support/audit-fixture.js";
import { sampleInsightsDataset } from "../test-support/insights-fixture.js";
import { comparison } from "../test-support/replay-expectations.js";
import { makeReplay } from "../test-support/replay-fixture.js";
import { makeSavingsReport } from "../test-support/savings-fixture.js";
import { makeTurn } from "../test-support/turn-fixture.js";
import { createApiClient, currentApiClient } from "./api-client.js";
import { ApiClientProvider, useApiClient } from "./api-context.js";
import { resetApiTransport, setApiTransport } from "./current-transport.js";
import { InMemoryTransport } from "./in-memory-transport.js";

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
