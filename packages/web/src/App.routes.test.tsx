// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 task 2.2: the shell reads and writes the route (route-grammar.md
// §4.2, §7). Each test drives the whole App over the real HttpTransport and a
// fake fetch, with an in-memory route source whose history it can inspect.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductProfile, Session, StatementAnswer } from "@agent-cost-analyzer/domain";
import { App } from "./App.js";
import { HttpTransport } from "./api-client/http-transport.js";
import { resetApiTransport, setApiTransport } from "./api-client/current-transport.js";
import { dashboardProfile } from "./baselines/dashboard-profile.js";
import { resetHostCapabilities } from "./host/current-host-capabilities.js";
import { MemoryRouteSource } from "./routes/memory-route-source.js";
import { resetViewStateStorage, setViewStateStorage } from "./state/current-view-state-storage.js";
import { memoryViewStateStorage } from "./state/view-state-storage.js";
import { makeAuditRollup, makeSessionAudit } from "./test-support/audit-fixture.js";
import { COST_FIXTURE_NOW, sampleCostComparison, sampleCostVariance } from "./test-support/cost-fixture.js";
import { sampleInsightsDataset } from "./test-support/insights-fixture.js";
import { sampleStatement } from "./test-support/statement-sample.js";
import { makeTurn } from "./test-support/turn-fixture.js";

const summary = (id: string, title: string, turnCount: number): Session => ({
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
const SESSIONS: Record<string, Session> = {
  s1: {
    ...full(S1, ["Reads the loader.", "Edits the loader.", "Runs the tests."]),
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

interface Options {
  hash?: string;
  stored?: unknown;
  // GET /api/product; null answers 404 (the fallback features), a promise holds it back.
  profile?: ProductProfile | null | Promise<ProductProfile>;
  active?: string;
  // Holds a request back until the returned promise settles (for races).
  gate?: (request: string) => Promise<void> | undefined;
}

function renderRouted({ hash = "", stored, profile = null, active: startActive = "vscode", gate }: Options = {}) {
  const source = new MemoryRouteSource(hash);
  const storage = memoryViewStateStorage();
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
      "/api/insights": { ...sampleInsightsDataset(), projects: [{ id: "portal", name: "Customer portal" }, { id: "billing", name: "Billing service" }] },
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
  // The extension's selectSession event, which the HTTP transport never sends.
  const handlers = new Set<(payload: unknown) => void>();
  setApiTransport({
    call: (method, params, signal) => http.call(method, params, signal),
    onEvent: (name, handler) => {
      if (name !== "selectSession") return () => undefined;
      handlers.add(handler);
      return () => void handlers.delete(handler);
    },
  });
  const emit = (payload: unknown) => act(() => handlers.forEach((handler) => handler(payload)));
  setViewStateStorage(memoryViewStateStorage());
  const user = userEvent.setup();
  const view = render(<App routeSource={source} lastRouteStorage={storage} />);
  return { source, storage, user, calls, emit, active: () => active, ...view };
}

const canonical = async (source: MemoryRouteSource, hash: string) => waitFor(() => expect(source.current()).toBe(hash));
const explanation = (text: string) => screen.findByText(text);
const turnRows = () => within(screen.getByRole("table", { name: "" })).getAllByRole("row").slice(1);
const openS1 = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole("button", { name: /Fix the loader/ }));
  await screen.findByRole("heading", { name: "Fix the loader" });
};

describe("App routes", () => {
  beforeEach(() => {
    // The dashboard's ranges come from the clock; only Date is faked.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(COST_FIXTURE_NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
    resetApiTransport();
    resetHostCapabilities();
    resetViewStateStorage();
  });

  describe("start", () => {
    it("starts in Learn with an empty hash and nothing stored, and the URL becomes #/learn", async () => {
      const { source } = renderRouted();
      expect(await screen.findByRole("button", { name: "Cache Basics" })).toBeInTheDocument();
      expect(screen.getByLabelText("Learn")).toBeChecked();
      await canonical(source, "#/learn");
      expect(source.length).toBe(1);
    });

    it("leaves the URL alone until the product profile settles", async () => {
      let settle: (profile: ProductProfile) => void = () => undefined;
      const profile = new Promise<ProductProfile>((resolve) => (settle = resolve));
      const { source } = renderRouted({ hash: "#/analyze/dashboard/compare?range=7", profile });
      await screen.findByRole("heading", { name: "Insights across all providers" });
      expect(source.current()).toBe("#/analyze/dashboard/compare?range=7");
      await act(async () => settle(dashboardProfile));
      await canonical(source, "#/analyze/dashboard/compare");
      expect(source.length).toBe(1);
    });
  });

  describe("mode", () => {
    it("Analyze pushes #/analyze; Back returns to Learn and Forward to Analyze", async () => {
      const { source, user } = renderRouted();
      await screen.findByRole("button", { name: "Cache Basics" });
      await canonical(source, "#/learn");
      await user.click(screen.getByLabelText("Analyze"));
      expect(source.entries).toEqual(["#/learn", "#/analyze"]);
      expect(await screen.findByRole("button", { name: /Fix the loader/ })).toBeInTheDocument();

      act(() => source.back());
      expect(await screen.findByRole("button", { name: "Cache Basics" })).toBeInTheDocument();
      expect(screen.getByLabelText("Learn")).toBeChecked();
      act(() => source.forward());
      expect(await screen.findByRole("button", { name: /Fix the loader/ })).toBeInTheDocument();
      expect(screen.getByLabelText("Analyze")).toBeChecked();
    });

    it("starting at #/analyze shows the session list", async () => {
      renderRouted({ hash: "#/analyze" });
      expect(await screen.findByRole("button", { name: /Fix the loader/ })).toBeInTheDocument();
      expect(screen.getByLabelText("Analyze")).toBeChecked();
      expect(screen.getByLabelText("Turns")).toBeChecked();
    });
  });

  describe("session and turn", () => {
    it("opening a session URL shows that session and turn", async () => {
      const { source } = renderRouted({ hash: "#/analyze/session/s1/turn/2" });
      expect(await screen.findByRole("heading", { name: "Fix the loader" })).toBeInTheDocument();
      expect(await explanation("Runs the tests.")).toBeInTheDocument();
      expect(turnRows()[2]).toHaveAttribute("aria-selected", "true");
      await canonical(source, "#/analyze/session/s1/turn/2");
      expect(source.length).toBe(1);
    });

    it("opening a session pushes; selecting a turn replaces; one action is one entry", async () => {
      const { source, user } = renderRouted({ hash: "#/analyze" });
      await openS1(user);
      expect(source.entries).toEqual(["#/analyze", "#/analyze/session/s1"]);
      await user.click(turnRows()[1]!);
      expect(await explanation("Edits the loader.")).toBeInTheDocument();
      expect(source.entries).toEqual(["#/analyze", "#/analyze/session/s1/turn/1"]);
      // The same row again writes nothing.
      await user.click(turnRows()[1]!);
      expect(source.length).toBe(2);
    });

    it("browser Back returns to the previous view, step by step, and Forward re-applies it", async () => {
      const { source, user } = renderRouted({ hash: "#/analyze" });
      await openS1(user);
      await user.click(turnRows()[1]!);
      await user.click(screen.getByLabelText("All sessions"));
      await screen.findByRole("table", { name: "Sessions" });
      expect(source.entries).toEqual(["#/analyze", "#/analyze/session/s1/turn/1", "#/analyze/rollup"]);

      act(() => source.back());
      expect(await explanation("Edits the loader.")).toBeInTheDocument();
      expect(screen.getByLabelText("Turns")).toBeChecked();
      act(() => source.back());
      await waitFor(() => expect(screen.queryByRole("heading", { name: "Fix the loader" })).not.toBeInTheDocument());
      expect(screen.getByText("Select a session to view its turns.")).toBeInTheDocument();
      act(() => source.forward());
      expect(await explanation("Edits the loader.")).toBeInTheDocument();
      expect(turnRows()[1]).toHaveAttribute("aria-selected", "true");
    });

    it("Turns after another view reopens the session that was open, from shell memory", async () => {
      const { source, user } = renderRouted({ hash: "#/analyze/session/s1/turn/2" });
      await explanation("Runs the tests.");
      await user.click(screen.getByLabelText("All sessions"));
      await user.click(screen.getByLabelText("Turns"));
      expect(await explanation("Runs the tests.")).toBeInTheDocument();
      expect(source.current()).toBe("#/analyze/session/s1/turn/2");
    });
  });

  describe("right pane", () => {
    it("replaces the URL with the pane, and a URL with a pane opens on it", async () => {
      const { source, user, unmount } = renderRouted({ hash: "#/analyze/session/s1" });
      await explanation("Reads the loader.");
      await user.click(screen.getByLabelText("Tools"));
      expect(source.entries).toEqual(["#/analyze/session/s1?pane=tools"]);

      unmount();
      renderRouted({ hash: "#/analyze/session/s1?pane=system-prompt" });
      await waitFor(() => expect(screen.getAllByLabelText("System prompt").at(-1)).toBeChecked());
    });
  });

  describe("Analyze views", () => {
    it("Tool audit pushes the session's audit, Back returns to its turns, and its URL opens it", async () => {
      const { source, user, unmount } = renderRouted({ hash: "#/analyze/session/s1" });
      await explanation("Reads the loader.");
      await user.click(screen.getByLabelText("Tool audit"));
      expect(await screen.findByRole("group", { name: "Failure rate" })).toHaveTextContent("75%");
      expect(source.entries).toEqual(["#/analyze/session/s1", "#/analyze/session/s1/audit"]);
      act(() => source.back());
      expect(await explanation("Reads the loader.")).toBeInTheDocument();
      expect(screen.getByLabelText("Turns")).toBeChecked();

      unmount();
      renderRouted({ hash: "#/analyze/session/s1/audit" });
      expect(await screen.findByRole("group", { name: "Failure rate" })).toBeInTheDocument();
    });

    it("All sessions pushes the rollup, a row opens its session's audit, and the rollup URL opens it", async () => {
      const { source, user, unmount } = renderRouted({ hash: "#/analyze" });
      await screen.findByRole("button", { name: /Fix the loader/ });
      await user.click(screen.getByLabelText("All sessions"));
      const table = await screen.findByRole("table", { name: "Sessions" });
      await user.click(within(table).getByRole("button", { name: "Fix the loader" }));
      expect(await screen.findByRole("group", { name: "Failure rate" })).toBeInTheDocument();
      expect(source.entries).toEqual(["#/analyze", "#/analyze/rollup", "#/analyze/session/s1/audit"]);

      unmount();
      const rollup = renderRouted({ hash: "#/analyze/rollup?range=all" });
      expect(await screen.findAllByRole("table", { name: "Sessions" })).not.toHaveLength(0);
      await canonical(rollup.source, "#/analyze/rollup");
    });

    it("Dashboard and its tab each push; Back returns to the previous tab; a tab URL opens that tab", async () => {
      const { source, user, unmount } = renderRouted({ hash: "#/analyze", profile: dashboardProfile });
      await screen.findByRole("button", { name: /Fix the loader/ });
      await user.click(screen.getByLabelText("Dashboard"));
      await screen.findByRole("heading", { name: "Insights across all providers" });
      const views = await screen.findByRole("radiogroup", { name: "Dashboard view" });
      await user.click(within(views).getByLabelText("Compare"));
      expect(source.entries).toEqual(["#/analyze", "#/analyze/dashboard", "#/analyze/dashboard/compare"]);
      act(() => source.back());
      await waitFor(() => expect(within(screen.getByRole("radiogroup", { name: "Dashboard view" })).getByLabelText("Overview")).toBeChecked());

      unmount();
      const opened = renderRouted({ hash: "#/analyze/dashboard/compare?range=7&unit=USD", profile: dashboardProfile });
      await waitFor(() => expect(within(screen.getAllByRole("radiogroup", { name: "Dashboard view" }).at(-1)!).getByLabelText("Compare")).toBeChecked());
      await canonical(opened.source, "#/analyze/dashboard/compare");
    });

    it("the Projects editor pushes, and its Back goes Back to the Billing tab that opened it", async () => {
      const { source, user } = renderRouted({ hash: "#/analyze/dashboard/billing", profile: dashboardProfile });
      await user.click(await screen.findByRole("button", { name: "Edit projects" }));
      expect(await screen.findByRole("heading", { name: "Projects" })).toBeInTheDocument();
      expect(source.entries).toEqual(["#/analyze/dashboard/billing", "#/analyze/projects"]);
      await user.click(screen.getByRole("button", { name: "← Back to the Dashboard" }));
      expect(await screen.findByRole("button", { name: "Edit projects" })).toBeInTheDocument();
      expect(source.current()).toBe("#/analyze/dashboard/billing");
      expect(source.length).toBe(2);
      act(() => source.forward());
      expect(await screen.findByRole("heading", { name: "Projects" })).toBeInTheDocument();
    });

    it("opened from its URL, the Projects editor's Back replaces it with the Billing tab", async () => {
      const { source, user } = renderRouted({ hash: "#/analyze/projects", profile: dashboardProfile });
      await user.click(await screen.findByRole("button", { name: "← Back to the Dashboard" }));
      expect(await screen.findByRole("button", { name: "Edit projects" })).toBeInTheDocument();
      expect(source.entries).toEqual(["#/analyze/dashboard/billing"]);
    });
  });

  describe("inspectors", () => {
    it("the turn inspector pushes; Escape goes Back to the session; its URL opens it, and closing replaces", async () => {
      const { source, user } = renderRouted({ hash: "#/analyze/session/s1/turn/1" });
      await explanation("Edits the loader.");
      await user.click(screen.getByRole("button", { name: "Inspect request/response" }));
      expect(await screen.findByRole("button", { name: /back to session/i })).toBeInTheDocument();
      expect(source.entries).toEqual(["#/analyze/session/s1/turn/1", "#/analyze/session/s1/turn/1/inspect"]);
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("button", { name: /back to session/i })).not.toBeInTheDocument());
      expect(source.current()).toBe("#/analyze/session/s1/turn/1");
      expect(source.length).toBe(2);
    });

    it("opened from its URL, closing the turn inspector replaces it with the session", async () => {
      const { source, user } = renderRouted({ hash: "#/analyze/session/s1/turn/1/inspect" });
      await user.click(await screen.findByRole("button", { name: /back to session/i }));
      expect(await explanation("Edits the loader.")).toBeInTheDocument();
      expect(source.entries).toEqual(["#/analyze/session/s1/turn/1"]);
    });

    it("the system prompt inspector pushes /prompt", async () => {
      const { source, user } = renderRouted({ hash: "#/analyze/session/s1?pane=system-prompt" });
      await user.click(await screen.findByRole("button", { name: "Open system prompt inspector" }));
      expect(await screen.findByRole("heading", { name: "System prompt inspector" })).toBeInTheDocument();
      expect(source.current()).toBe("#/analyze/session/s1/prompt?pane=system-prompt");
      act(() => source.back());
      await waitFor(() => expect(screen.queryByRole("heading", { name: "System prompt inspector" })).not.toBeInTheDocument());
    });
  });

  describe("log provider", () => {
    it("the header's provider pushes the route and switches the server; Back switches it back", async () => {
      const { source, user, active } = renderRouted({ hash: "#/analyze" });
      await screen.findByRole("button", { name: /Fix the loader/ });
      await user.selectOptions(screen.getByLabelText("Log provider"), "claude-code");
      expect(await screen.findByRole("button", { name: /Plan the change/ })).toBeInTheDocument();
      expect(source.entries).toEqual(["#/analyze", "#/analyze?provider=claude-code"]);
      expect(active()).toBe("claude-code");
      act(() => source.back());
      expect(await screen.findByRole("button", { name: /Fix the loader/ })).toBeInTheDocument();
      expect(active()).toBe("vscode");
    });

    it("a session URL of another provider switches the server first, then shows the session", async () => {
      const { source, calls } = renderRouted({ hash: "#/analyze/session/c1/turn/1?provider=claude-code" });
      expect(await explanation("Makes the change.")).toBeInTheDocument();
      expect(calls.indexOf("PUT /api/log-providers/active")).toBeLessThan(calls.indexOf("GET /api/sessions/c1"));
      expect(source.entries).toEqual(["#/analyze/session/c1/turn/1?provider=claude-code"]);
    });

    it("an Analyze route chosen before the active provider is known names the active one, not the default", async () => {
      const { source, user, active } = renderRouted({ active: "claude-code" });
      await user.click(await screen.findByLabelText("Analyze"));
      expect(await screen.findByRole("button", { name: /Plan the change/ })).toBeInTheDocument();
      await canonical(source, "#/analyze?provider=claude-code");
      expect(active()).toBe("claude-code");
    });
  });

  describe("races", () => {
    it("a slower switch to an earlier route's provider does not replace the newer route's", async () => {
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => (release = resolve));
      const { source, user, active, calls } = renderRouted({
        hash: "#/analyze",
        gate: (request) => (request.endsWith('{"id":"claude-code"}') ? held : undefined),
      });
      await screen.findByRole("button", { name: /Fix the loader/ });
      await user.selectOptions(screen.getByLabelText("Log provider"), "claude-code");
      expect(source.current()).toBe("#/analyze?provider=claude-code");
      act(() => source.back());
      // The route's provider is asked for again, after the held switch.
      await waitFor(() => expect(calls.filter((call) => call === "PUT /api/log-providers/active")).toHaveLength(2));
      expect(active()).toBe("vscode");
      await act(async () => release());
      await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
      expect(await screen.findByRole("button", { name: /Fix the loader/ })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Plan the change/ })).not.toBeInTheDocument();
      expect(screen.getByLabelText("Log provider")).toHaveValue("vscode");
      expect(source.current()).toBe("#/analyze");
    });

    it("a session that loads after the app has gone sets nothing", async () => {
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => (release = resolve));
      const errors = vi.spyOn(console, "error");
      const { unmount, calls } = renderRouted({ hash: "#/analyze/session/s1", gate: (request) => (request === "GET /api/sessions/s1" ? held : undefined) });
      await waitFor(() => expect(calls).toContain("GET /api/sessions/s1"));
      unmount();
      await act(async () => release());
      expect(errors).not.toHaveBeenCalled();
      errors.mockRestore();
    });
  });

  // A startup fetch that answers just before a click: React runs the effects
  // of the render it caused only after the click's update (CI's slow runner
  // hit this with the product profile). What the click shows must not depend
  // on which answer came last.
  describe("a click as a startup fetch answers", () => {
    const STARTUP = ["GET /api/product", "GET /api/log-providers", "GET /api/health", "GET /api/config/status", "GET /api/learn/scenarios", "GET /api/sessions"];
    const ACTIONS = [
      { name: "Analyze", from: "", ready: "Analyze", click: "Analyze", shows: "Turns", url: "#/analyze" },
      { name: "Dashboard", from: "#/analyze", ready: "Dashboard", click: "Dashboard", shows: "Dashboard", url: "#/analyze/dashboard" },
      { name: "Learn", from: "#/analyze", ready: "Learn", click: "Learn", shows: "Learn", url: "#/learn" },
    ];
    for (const held of STARTUP) {
      for (const action of ACTIONS) {
        it(`${action.name} shows at once when ${held} answers just before the click`, async () => {
          let release: () => void = () => undefined;
          const gate = new Promise<void>((resolve) => (release = resolve));
          const { source, container } = renderRouted({ hash: action.from, gate: (request) => (request === held ? gate : undefined) });
          await screen.findByLabelText(action.ready);
          // Click on the answer's first DOM change (a microtask after its
          // commit, before its effects), or soon after if it changes nothing.
          const actEnvironment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
          actEnvironment.IS_REACT_ACT_ENVIRONMENT = false;
          await new Promise<void>((resolve) => {
            const click = () => {
              observer.disconnect();
              clearTimeout(timer);
              fireEvent.click(screen.getByLabelText(action.click));
              resolve();
            };
            const observer = new MutationObserver(click);
            const timer = setTimeout(click, 200);
            observer.observe(container, { subtree: true, childList: true, attributes: true, characterData: true });
            release();
          });
          actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
          expect(screen.getByLabelText(action.shows)).toBeChecked();
          await canonical(source, action.url);
          expect(screen.getByLabelText(action.shows)).toBeChecked();
        });
      }
    }
  });

  describe("Learn", () => {
    it("opening a scenario pushes; the scrubber replaces; a scenario URL opens it at its turn", async () => {
      const { source, user, unmount } = renderRouted({ hash: "#/learn" });
      await user.click(await screen.findByRole("button", { name: "Cache Basics" }));
      expect(await explanation("First scenario turn.")).toBeInTheDocument();
      expect(source.entries).toEqual(["#/learn", "#/learn/scenario/cache-basics"]);
      await user.click(turnRows()[1]!);
      expect(await explanation("Second scenario turn.")).toBeInTheDocument();
      expect(source.entries).toEqual(["#/learn", "#/learn/scenario/cache-basics/turn/1"]);

      unmount();
      renderRouted({ hash: "#/learn/scenario/cache-basics/turn/1" });
      expect(await screen.findAllByText("Second scenario turn.")).not.toHaveLength(0);
    });
  });

  describe("selectSession host event", () => {
    it("pushes the session route the event asks for, as one entry", async () => {
      const { source, emit } = renderRouted({ hash: "#/learn" });
      await screen.findByRole("button", { name: "Cache Basics" });
      await canonical(source, "#/learn");
      emit({ sessionId: "s1", tab: "tools" });
      await waitFor(() => expect(screen.getByLabelText("Tools")).toBeChecked());
      expect(await screen.findByRole("heading", { name: "Fix the loader" })).toBeInTheDocument();
      expect(source.entries).toEqual(["#/learn", "#/analyze/session/s1?pane=tools"]);
      emit({ sessionId: "cache-basics", mode: "learn" });
      expect(await explanation("First scenario turn.")).toBeInTheDocument();
      expect(source.entries).toEqual(["#/learn", "#/analyze/session/s1?pane=tools", "#/learn/scenario/cache-basics"]);
    });
  });

  describe("semantic fallbacks (§4.2)", () => {
    it("an unknown provider opens the active provider's list, with a notice", async () => {
      const { source } = renderRouted({ hash: "#/analyze/audit?provider=nope" });
      expect(await screen.findByText("Unknown log source nope")).toBeInTheDocument();
      await canonical(source, "#/analyze/audit");
      expect(source.length).toBe(1);
    });

    it("a session that answers 404 opens that provider's list, with a notice that ids change", async () => {
      const { source, user } = renderRouted({ hash: "#/analyze/session/gone/turn/2" });
      expect(await screen.findByText(/Session gone was not found.*Claude Code, pi and mitmproxy session ids change/)).toBeInTheDocument();
      await canonical(source, "#/analyze");
      expect(source.length).toBe(1);
      expect(await screen.findByRole("button", { name: /Fix the loader/ })).toBeInTheDocument();
      // The notice goes when the user moves on.
      await openS1(user);
      expect(screen.queryByText(/Session gone was not found/)).not.toBeInTheDocument();
    });

    it("a turn past the end opens turn 0 with no inspector", async () => {
      const { source } = renderRouted({ hash: "#/analyze/session/s1/turn/9/inspect" });
      expect(await explanation("Reads the loader.")).toBeInTheDocument();
      await canonical(source, "#/analyze/session/s1");
      expect(screen.queryByRole("button", { name: /back to session/i })).not.toBeInTheDocument();
      expect(source.length).toBe(1);
    });

    it("an unknown scenario opens the Learn list", async () => {
      const { source } = renderRouted({ hash: "#/learn/scenario/nope" });
      expect(await screen.findByRole("button", { name: "Cache Basics" })).toBeInTheDocument();
      await canonical(source, "#/learn");
    });

    it("a tab or view the host does not offer becomes its normalized route", async () => {
      const fallback = renderRouted({ hash: "#/analyze/dashboard/compare" });
      await canonical(fallback.source, "#/analyze/dashboard");
      fallback.unmount();
      const standalone = renderRouted({ hash: "#/analyze/savings", profile: dashboardProfile });
      await canonical(standalone.source, "#/analyze/dashboard/savings");
      expect(standalone.source.length).toBe(1);
    });
  });

  describe("the stored last route", () => {
    it("is restored when the hash is empty", async () => {
      const { source } = renderRouted({ stored: "#/analyze/session/s1/turn/1" });
      expect(await explanation("Edits the loader.")).toBeInTheDocument();
      expect(source.entries).toEqual(["#/analyze/session/s1/turn/1"]);
    });

    it("loses to a hash that is present", async () => {
      const { source } = renderRouted({ hash: "#/analyze/rollup", stored: "#/analyze/session/s1/turn/1" });
      expect(await screen.findByRole("table", { name: "Sessions" })).toBeInTheDocument();
      expect(source.entries).toEqual(["#/analyze/rollup"]);
    });

    it("is ignored when it is not its own canonical form", async () => {
      const { source } = renderRouted({ stored: "#/analyze/session/s1?provider=vscode" });
      expect(await screen.findByRole("button", { name: "Cache Basics" })).toBeInTheDocument();
      await canonical(source, "#/learn");
    });

    it("is written on every committed route change", async () => {
      const { storage, user } = renderRouted({ hash: "#/analyze" });
      await waitFor(() => expect(storage.get("lastRoute")).toBe("#/analyze"));
      await openS1(user);
      await waitFor(() => expect(storage.get("lastRoute")).toBe("#/analyze/session/s1"));
      await user.click(turnRows()[2]!);
      await waitFor(() => expect(storage.get("lastRoute")).toBe("#/analyze/session/s1/turn/2"));
    });
  });
});
