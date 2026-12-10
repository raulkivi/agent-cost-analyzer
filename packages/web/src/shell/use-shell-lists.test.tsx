// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { resetApiTransport, setApiTransport } from "../api-client/current-transport.js";
import { InMemoryTransport, type InMemoryAnswers } from "../api-client/in-memory-transport.js";
import { useShellLists } from "./use-shell-lists.js";

const scenario = { id: "scenario-1" } as Session;
const session = { id: "session-1" } as Session;

function install(answers: InMemoryAnswers): InMemoryTransport {
  const transport = new InMemoryTransport(answers);
  setApiTransport(transport);
  return transport;
}

afterEach(() => resetApiTransport());

describe("useShellLists", () => {
  it("loads the Learn scenarios and the Analyze sessions, scenarios first", async () => {
    const transport = install({ listLearnScenarios: [scenario], listSessions: [session] });
    const { result } = renderHook(() => useShellLists("vscode"));
    expect(result.current.forMode("learn").load).toEqual({ status: "loading" });
    expect(result.current.forMode("analyze").load).toEqual({ status: "loading" });
    await waitFor(() => expect(result.current.forMode("analyze").load).toEqual({ status: "ready", items: [session] }));
    expect(result.current.forMode("learn").load).toEqual({ status: "ready", items: [scenario] });
    expect(result.current.sessions).toEqual([session]);
    expect(result.current.scenarios).toEqual([scenario]);
    expect(transport.calls.map((call) => call.method)).toEqual(["listLearnScenarios", "listSessions"]);
  });

  it("holds no items while a list loads or has failed", async () => {
    install({ listLearnScenarios: () => Promise.reject(new Error("no fixtures")), listSessions: () => new Promise(() => undefined) });
    const { result } = renderHook(() => useShellLists("vscode"));
    expect(result.current.sessions).toEqual([]);
    expect(result.current.scenarios).toBeNull();
    await waitFor(() => expect(result.current.forMode("learn").load).toEqual({ status: "error", message: "no fixtures" }));
    expect(result.current.scenarios).toBeNull();
  });

  it("retries only the list of the mode whose retry was asked for", async () => {
    let failures = 1;
    const transport = install({
      listLearnScenarios: [scenario],
      listSessions: () => (failures-- > 0 ? Promise.reject(new Error("status 500")) : [session]),
    });
    const { result } = renderHook(() => useShellLists("vscode"));
    await waitFor(() => expect(result.current.forMode("analyze").load).toEqual({ status: "error", message: "status 500" }));
    act(() => result.current.forMode("analyze").retry());
    expect(result.current.forMode("analyze").load).toEqual({ status: "loading" });
    await waitFor(() => expect(result.current.forMode("analyze").load).toEqual({ status: "ready", items: [session] }));
    expect(transport.calls.map((call) => call.method)).toEqual(["listLearnScenarios", "listSessions", "listSessions"]);
  });

  it("reloads the sessions when the active provider changes, and drops the older answer", async () => {
    const answers: ((value: Session[]) => void)[] = [];
    const transport = install({
      listLearnScenarios: [scenario],
      listSessions: () => new Promise<Session[]>((resolve) => answers.push(resolve)),
    });
    const { result, rerender } = renderHook(({ provider }) => useShellLists(provider), { initialProps: { provider: "vscode" } });
    await waitFor(() => expect(answers).toHaveLength(1));
    rerender({ provider: "claude-code" });
    await waitFor(() => expect(answers).toHaveLength(2));
    await act(async () => answers[1]!([session]));
    await waitFor(() => expect(result.current.forMode("analyze").load).toEqual({ status: "ready", items: [session] }));
    await act(async () => answers[0]!([{ id: "stale" } as Session]));
    expect(result.current.forMode("analyze").load).toEqual({ status: "ready", items: [session] });
    expect(transport.calls.filter((call) => call.method === "listLearnScenarios")).toHaveLength(1);
  });
});
