// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The harness of the App's route tests (task 2.2, and 2.3 for the webview
// host): the whole App over the real HttpTransport and a fake fetch, with an
// in-memory route source whose history a test can inspect. The host is what
// it injects: the storage of the last route, and the events it sends.
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect } from "vitest";
import type { ProductProfile, Session, StatementAnswer } from "@agent-cost-analyzer/domain";
import { App } from "../App.js";
import { HttpTransport } from "../api-client/http-transport.js";
import { setApiTransport } from "../api-client/current-transport.js";
import { MemoryRouteSource } from "../routes/memory-route-source.js";
import { setViewStateStorage } from "../state/current-view-state-storage.js";
import { memoryViewStateStorage, type ViewStateStorage } from "../state/view-state-storage.js";
import { makeAuditRollup, makeSessionAudit } from "./audit-fixture.js";
import { sampleCostComparison, sampleCostSeries, sampleCostVariance } from "./cost-fixture.js";
import { sampleInsightsDataset } from "./insights-fixture.js";
import { comparison } from "./replay-expectations.js";
import { makeReplay, REPLAY_PROFILES } from "./replay-fixture.js";
import { makeSavingsReport } from "./savings-fixture.js";
import { sampleStatement } from "./statement-sample.js";
import { makeTurn } from "./turn-fixture.js";

export const summary = (id: string, title: string, turnCount: number): Session => ({
  id,
  mode: "analyze",
  title,
  model: "example-model",
  usageDataAvailable: true,
  turns: [],
  turnCount,
  costAiCredits: { known: false, reason: "not extracted" },
});
const full = (base: Session, explanations: string[]): Session => ({
  ...base,
  turns: explanations.map((explanation, index) => makeTurn({ index, explanation })),
  systemPrompt: [],
  toolInventory: [],
});

const S1 = summary("s1", "Fix the loader", 3);
const S2 = summary("s2", "Write the docs", 1);
const C1 = summary("c1", "Plan the change", 2);
export const SESSIONS: Record<string, Session> = {
  s1: {
    ...full(S1, ["Reads the loader.", "Edits the loader.", "Runs the tests."]),
    providerId: "vscode",
    systemPrompt: [{ kind: "built-in", label: "Base system prompt", tokenCount: { known: false, reason: "not broken down" } }],
  },
  s2: full(S2, ["Drafts the guide."]),
  c1: full(C1, ["Plans the change.", "Makes the change."]),
};
const SCENARIO: Session = {
  ...full(summary("cache-basics", "Cache Basics", 2), ["First scenario turn.", "Second scenario turn."]),
  mode: "learn",
};
const PROVIDERS = [
  { id: "vscode", label: "VS Code", available: true },
  { id: "claude-code", label: "Claude Code", available: true },
];
const draft: StatementAnswer = { statement: sampleStatement(), canIssue: { ok: true }, issuedPeriods: [] };
const projectsState = { status: "valid", file: { version: 1, projects: [], aliases: {}, captureRules: [] }, problems: [], location: "/x/projects.json" };

export interface RoutedOptions {
  hash?: string;
  stored?: unknown;
  // Where the last route is kept (the host's storage); a fresh one when absent.
  storage?: ViewStateStorage;
  // Whether the host asks for the app's own Back button.
  backControl?: boolean;
  // GET /api/product; null answers 404 (the fallback features), a promise holds it back.
  profile?: ProductProfile | null | Promise<ProductProfile>;
  active?: string;
  // Holds a request back until the returned promise settles (for races).
  gate?: (request: string) => Promise<void> | undefined;
}

export function renderRouted({ hash = "", stored, storage = memoryViewStateStorage(), backControl = false, profile = null, active: startActive = "vscode", gate }: RoutedOptions = {}) {
  const source = new MemoryRouteSource(hash);
  if (stored !== undefined) storage.set("lastRoute", stored);
  let active = startActive;
  const calls: string[] = [];
  const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: () => Promise.resolve(body), text: () => Promise.resolve(String(body)) });
  // The server handles each request at once; a gate holds back its answer.
  const answer = async (path: string, init?: { method?: string; body?: string }): Promise<ReturnType<typeof json>> => {
    const request = `${init?.method ?? "GET"} ${path}`;
    calls.push(request);
    const response = handle(path, init);
    await gate?.(`${request} ${init?.body ?? ""}`.trim());
    return response;
  };
  const handle = async (path: string, init?: { method?: string; body?: string }): Promise<ReturnType<typeof json>> => {
    const bare = path.split("?")[0]!;
    if (bare === "/api/product") return profile === null ? json({ error: "Not found" }, 404) : json(await profile);
    if (bare === "/api/log-providers") return json({ providers: PROVIDERS, activeProviderId: active });
    if (bare === "/api/log-providers/active") {
      active = (JSON.parse(init?.body ?? "{}") as { id: string }).id;
      return json({ providers: PROVIDERS, activeProviderId: active });
    }
    if (bare === "/api/sessions") return json(active === "claude-code" ? [C1] : [S1, S2]);
    // Session replay (task 3.6): the replay answers with the model asked for.
    if (bare === "/api/sessions/s1/replay") return json(makeReplay({ model: new URL(path, "http://x").searchParams.get("model") ?? "" }));
    if (bare === "/api/sessions/s1/replay/compare") return json(comparison);
    const session = /^\/api\/sessions\/([^/]+)$/.exec(bare);
    if (session) {
      const found = SESSIONS[session[1]!];
      const ofActive = found && (active === "claude-code") === (found.id === "c1");
      return ofActive ? json(found) : json({ error: "Session not found" }, 404);
    }
    const fixed: Record<string, unknown> = {
      "/api/health": { status: "ok", version: "0.1.0" },
      "/api/learn/scenarios": [SCENARIO],
      "/api/config/status": { checkedAt: "2026-08-08T00:00:00.000Z", vscodeUserSettingsPath: "/x", loggingEnabled: true, maxRetainedSessionLogs: 200, minRetainedSessionLogsThreshold: 200, warnings: [] },
      "/api/sessions/s1/audit": makeSessionAudit({ sessionId: "s1" }),
      "/api/sessions/s1/system-prompt": "You are a helpful assistant.",
      "/api/audit": makeAuditRollup({ sessions: [{ sessionId: "s1", title: "Fix the loader", toolCalls: 4, failed: 3, unknown: 0 }] }),
      "/api/vendors": REPLAY_PROFILES,
      "/api/insights": { ...sampleInsightsDataset(), projects: [{ id: "portal", name: "Customer portal" }, { id: "billing", name: "Billing service" }] },
      "/api/savings": makeSavingsReport(),
      "/api/cost/timeseries": sampleCostSeries(),
      "/api/cost/compare": sampleCostComparison(),
      "/api/cost/variance": sampleCostVariance(),
      "/api/statements": draft,
      "/api/projects": projectsState,
      "/api/repositories": { repositories: [], unattributed: [], providers: [] },
    };
    if (bare in fixed) return json(fixed[bare]);
    throw new Error(`No fixture for ${path}`);
  };
  const http = new HttpTransport(answer as unknown as typeof fetch);
  // The extension's host events, which the HTTP transport never sends.
  const handlers = new Map<string, Set<(payload: unknown) => void>>();
  setApiTransport({
    call: (method, params, signal) => http.call(method, params, signal),
    onEvent: (name, handler) => {
      const set = handlers.get(name) ?? new Set();
      handlers.set(name, set);
      set.add(handler);
      return () => void set.delete(handler);
    },
  });
  const emitEvent = (name: string, payload?: unknown) => act(() => (handlers.get(name) ?? []).forEach((handler) => handler(payload)));
  const emit = (payload: unknown) => emitEvent("selectSession", payload);
  // Without act: for a test that delivers an event inside a DOM callback of
  // a commit, before that render's effects (IS_REACT_ACT_ENVIRONMENT off).
  const emitEventNow = (name: string, payload?: unknown) => (handlers.get(name) ?? []).forEach((handler) => handler(payload));
  setViewStateStorage(memoryViewStateStorage());
  const user = userEvent.setup();
  const view = render(<App routeSource={source} lastRouteStorage={storage} backControl={backControl} />);
  return { source, storage, user, calls, emit, emitEvent, emitEventNow, active: () => active, ...view };
}

export const canonical = async (source: MemoryRouteSource, hash: string) => waitFor(() => expect(source.current()).toBe(hash));
export const explanation = (text: string) => screen.findByText(text);
export const turnRows = () => within(screen.getByRole("table", { name: "" })).getAllByRole("row").slice(1);
export const openS1 = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole("button", { name: /Fix the loader/ }));
  await screen.findByRole("heading", { name: "Fix the loader" });
};
