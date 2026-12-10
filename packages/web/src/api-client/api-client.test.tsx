// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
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
