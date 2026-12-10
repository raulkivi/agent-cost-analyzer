// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { App } from "../App.js";
import { HttpTransport } from "../api-client/http-transport.js";
import { resetApiTransport, setApiTransport } from "../api-client/current-transport.js";
import { resetHostCapabilities, setHostCapabilities } from "../host/current-host-capabilities.js";
import type { HostCapabilities } from "../host/host-capabilities.js";
import { resetViewStateStorage, setViewStateStorage } from "../state/current-view-state-storage.js";
import { memoryViewStateStorage, type ViewStateStorage } from "../state/view-state-storage.js";

// Shared harness for the Ledger v2 phase 0 behavior baselines. It drives the
// public <App /> through the real HttpTransport over a fake fetch, so the
// fixtures are keyed by request path and survive the routing and feature
// split of phases 2 and 3. No assertions in here.

// A route answers with a JSON body, or a function that computes it from the
// request path; throw from the function (or return { status }) to fail it.
export type BaselineRoute = unknown | ((path: string, init?: { method?: string; body?: string }) => unknown);
export type BaselineRoutes = Record<string, BaselineRoute>;

// The routes every standalone launch asks for, so a view's fixture only adds its own.
export function standaloneBaselineRoutes(extra: BaselineRoutes = {}): BaselineRoutes {
  return {
    "/api/health": { status: "ok", version: "0.1.0" },
    "/api/learn/scenarios": [],
    "/api/log-providers": { providers: [{ id: "vscode", label: "VS Code", available: true }], activeProviderId: "vscode" },
    "/api/config/status": { checkedAt: "2026-08-08T00:00:00.000Z", vscodeUserSettingsPath: "/x", loggingEnabled: true, maxRetainedSessionLogs: 200, minRetainedSessionLogsThreshold: 200, warnings: [] },
    ...extra,
  };
}

export interface BaselineAppOptions {
  // Keyed by the full request path including the query ("/api/sessions/s1"); a key without the query also answers requests that carry one.
  routes: BaselineRoutes;
  // GET /api/product; omitted answers 404, which gives today's standalone UI.
  profile?: unknown;
  capabilities?: HostCapabilities;
  // The panel width the app lays out for; omitted keeps jsdom's default (the wide layout).
  panelWidth?: number;
  // The view-state storage the app starts with; a fresh in-memory one when omitted.
  storage?: ViewStateStorage;
}

export function renderBaselineApp({ routes, profile, capabilities, panelWidth, storage = memoryViewStateStorage() }: BaselineAppOptions) {
  const transportCalls: string[] = [];
  const answer = (path: string, init?: { method?: string; body?: string }) => {
    transportCalls.push(path);
    const route = path in routes ? routes[path] : routes[path.split("?")[0]!];
    if (path === "/api/product") {
      return profile === undefined ? { status: 404, body: { error: "Not found" } } : { status: 200, body: profile };
    }
    if (route === undefined) {
      return Promise.reject(new Error(`Baseline fixture has no route for ${path}`));
    }
    const body = typeof route === "function" ? (route as (p: string, i?: typeof init) => unknown)(path, init) : route;
    return { status: 200, body };
  };
  const fakeFetch = async (path: string, init?: { method?: string; body?: string }) => {
    const { status, body } = (await answer(path, init)) as { status: number; body: unknown };
    return { ok: status < 400, status, json: () => Promise.resolve(body), text: () => Promise.resolve(String(body)) };
  };
  if (panelWidth !== undefined) {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly callback: ResizeObserverCallback) {}
        observe(target: Element) {
          this.callback([{ target, contentRect: { width: panelWidth } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver);
        }
        unobserve() {}
        disconnect() {}
      },
    );
  }
  setApiTransport(new HttpTransport(fakeFetch as unknown as typeof fetch));
  setViewStateStorage(storage);
  if (capabilities) setHostCapabilities(capabilities);
  const user = userEvent.setup();
  const view = render(<App />);
  return { user, transportCalls, ...view };
}

// For afterEach: back to the defaults every other App test starts from.
export function resetBaselineApp(): void {
  vi.unstubAllGlobals();
  resetApiTransport();
  resetHostCapabilities();
  resetViewStateStorage();
}

// Visible cell text of every body row, in order (header rows excluded).
export function tableRows(table: HTMLElement): string[][] {
  return within(table)
    .getAllByRole("row")
    .filter((row) => within(row).queryAllByRole("columnheader").length === 0)
    .map((row) => within(row).getAllByRole("cell").map((cell) => (cell.textContent ?? "").trim()));
}

// Column header text, in order.
export function tableHeaders(table: HTMLElement): string[] {
  return within(table)
    .getAllByRole("columnheader")
    .map((cell) => (cell.textContent ?? "").trim())
    .filter((text) => text.length > 0);
}

// Stat tiles are role=group named by their label; the value comes back with
// its note joined on (e.g. "75%3 of 4 with a known outcome"), because the
// label/value/note have no roles of their own to tell them apart.
export function tileValues(container: HTMLElement, labels: string[]): Record<string, string> {
  return Object.fromEntries(
    labels.map((label) => {
      const text = (within(container).getByRole("group", { name: label }).textContent ?? "").trim();
      return [label, text.startsWith(label) ? text.slice(label.length) : text];
    }),
  );
}

// A chart's "View as table" rows keep their label in a row header, which
// tableRows leaves out; this returns header then cells, in order.
export function chartTableRows(table: HTMLElement): string[][] {
  return within(table)
    .getAllByRole("row")
    .filter((row) => within(row).queryAllByRole("columnheader").length === 0)
    .map((row) => [...within(row).getAllByRole("rowheader"), ...within(row).getAllByRole("cell")].map((cell) => (cell.textContent ?? "").trim()));
}
