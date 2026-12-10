// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { sampleInsightsDataset } from "../test-support/insights-fixture.js";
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

describe("createApiClient: dashboard", () => {
  it("passes each cost, billing and projects call to the transport method of the same name, with its params", async () => {
    const transport = new InMemoryTransport({
      getCostTimeSeries: { lines: [] },
      getCostComparison: { rows: [] },
      getProjectCost: { byVendor: [] },
      getCostVariance: { steps: [] },
      getStatement: { issuedPeriods: [] },
      issueStatement: { issuedPeriods: ["2026-10"] },
      getCostEstimate: { p50: 1 },
      getProjects: { status: "missing" },
      saveProjects: { status: "valid" },
      getRepositoryList: { repositories: [] },
    });
    const client = createApiClient(transport);
    const file = { version: 1 as const, projects: [], aliases: {}, captureRules: [] };

    await client.getCostTimeSeries({ since: "2026-08-09", bucket: "week" });
    await client.getCostComparison({ since: "2026-08-09", until: "2026-11-06", groupBy: "project", ids: ["a", "b"] });
    await client.getProjectCost({ projectId: "portal" });
    await client.getCostVariance({ groupBy: "project", id: "portal", periodA: "2026-08", periodB: "2026-11" });
    await client.getStatement({ projectId: "portal", period: "2026-10" });
    await client.issueStatement("portal", "2026-10");
    await client.getCostEstimate({ projectId: "portal", activeDays: 20, historyWeeks: 12 });
    await client.getProjects();
    await client.saveProjects(file);
    await client.getRepositoryList();

    expect(transport.calls).toEqual([
      { method: "getCostTimeSeries", params: { since: "2026-08-09", bucket: "week" } },
      { method: "getCostComparison", params: { since: "2026-08-09", until: "2026-11-06", groupBy: "project", ids: ["a", "b"] } },
      { method: "getProjectCost", params: { projectId: "portal" } },
      { method: "getCostVariance", params: { groupBy: "project", id: "portal", periodA: "2026-08", periodB: "2026-11" } },
      { method: "getStatement", params: { projectId: "portal", period: "2026-10" } },
      { method: "issueStatement", params: { projectId: "portal", period: "2026-10" } },
      { method: "getCostEstimate", params: { projectId: "portal", activeDays: 20, historyWeeks: 12 } },
      { method: "getProjects", params: undefined },
      { method: "saveProjects", params: { file } },
      { method: "getRepositoryList", params: undefined },
    ]);
  });

  it("gets the dashboard's dataset through the same getInsights the savings details use", async () => {
    const transport = new InMemoryTransport({ getInsights: sampleInsightsDataset() });

    await expect(createApiClient(transport).getInsights({ since: "2026-10-11", limit: 200 })).resolves.toMatchObject({ generatedAt: "2026-10-11T08:00:00.000Z" });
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
