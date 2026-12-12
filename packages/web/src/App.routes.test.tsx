// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 task 2.2: the shell reads and writes the route (route-grammar.md
// §4.2, §7). Each test drives the whole App over the real HttpTransport and a
// fake fetch, with an in-memory route source whose history it can inspect.
// Task 2.3 runs the same behaviors once per host: the standalone app keeps
// the last route in localStorage, the VS Code webview in its own state (the
// hosts differ in that storage, and in the route source main.tsx injects).
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductProfile } from "@agent-cost-analyzer/domain";
import { resetApiTransport } from "./api-client/current-transport.js";
import { dashboardProfile } from "./baselines/dashboard-profile.js";
import { resetHostCapabilities } from "./host/current-host-capabilities.js";
import { resetViewStateStorage } from "./state/current-view-state-storage.js";
import { COST_FIXTURE_NOW } from "./test-support/cost-fixture.js";
import {
  canonical,
  explanation,
  openS1,
  renderRouted as renderRoutedIn,
  turnRows,
  type RoutedOptions,
} from "./test-support/routed-app.js";
import { ROUTE_HOSTS } from "./test-support/route-hosts.js";

describe.each(ROUTE_HOSTS)("App routes ($name host)", ({ storage: hostStorage, backControl }) => {
  const renderRouted = (options: RoutedOptions = {}) => renderRoutedIn({ storage: hostStorage(), backControl, ...options });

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
      const { source } = renderRouted({ hash: "#/analyze/dashboard/compare?range=7&versus=previous", profile });
      await screen.findByRole("heading", { name: "Insights across all providers" });
      expect(source.current()).toBe("#/analyze/dashboard/compare?range=7&versus=previous");
      await act(async () => settle(dashboardProfile));
      await canonical(source, "#/analyze/dashboard/compare?range=7");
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
      expect(screen.getByRole("tab", { name: "Turns" })).toHaveAttribute("aria-selected", "true");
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
      await user.click(screen.getByRole("tab", { name: "All sessions" }));
      await screen.findByRole("table", { name: "Sessions" });
      expect(source.entries).toEqual(["#/analyze", "#/analyze/session/s1/turn/1", "#/analyze/rollup"]);

      act(() => source.back());
      expect(await explanation("Edits the loader.")).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: "Turns" })).toHaveAttribute("aria-selected", "true");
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
      await user.click(screen.getByRole("tab", { name: "All sessions" }));
      await user.click(screen.getByRole("tab", { name: "Turns" }));
      expect(await explanation("Runs the tests.")).toBeInTheDocument();
      expect(source.current()).toBe("#/analyze/session/s1/turn/2");
    });
  });

  describe("right pane", () => {
    it("replaces the URL with the pane, and a URL with a pane opens on it", async () => {
      const { source, user, unmount } = renderRouted({ hash: "#/analyze/session/s1" });
      await explanation("Reads the loader.");
      await user.click(screen.getByRole("tab", { name: "Tools" }));
      expect(source.entries).toEqual(["#/analyze/session/s1?pane=tools"]);

      unmount();
      renderRouted({ hash: "#/analyze/session/s1?pane=system-prompt" });
      await waitFor(() => expect(screen.getAllByRole("tab", { name: "System prompt" }).at(-1)).toHaveAttribute("aria-selected", "true"));
    });
  });

  describe("Analyze views", () => {
    it("Tool audit pushes the session's audit, Back returns to its turns, and its URL opens it", async () => {
      const { source, user, unmount } = renderRouted({ hash: "#/analyze/session/s1" });
      await explanation("Reads the loader.");
      await user.click(screen.getByRole("tab", { name: "Tool audit" }));
      expect(await screen.findByRole("group", { name: "Failure rate" })).toHaveTextContent("75%");
      expect(source.entries).toEqual(["#/analyze/session/s1", "#/analyze/session/s1/audit"]);
      act(() => source.back());
      expect(await explanation("Reads the loader.")).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: "Turns" })).toHaveAttribute("aria-selected", "true");

      unmount();
      renderRouted({ hash: "#/analyze/session/s1/audit" });
      expect(await screen.findByRole("group", { name: "Failure rate" })).toBeInTheDocument();
    });

    it("All sessions pushes the rollup, a row opens its session's audit, and the rollup URL opens it", async () => {
      const { source, user, unmount } = renderRouted({ hash: "#/analyze" });
      await screen.findByRole("button", { name: /Fix the loader/ });
      await user.click(screen.getByRole("tab", { name: "All sessions" }));
      const table = await screen.findByRole("table", { name: "Sessions" });
      await user.click(within(table).getByRole("button", { name: "Fix the loader" }));
      expect(await screen.findByRole("group", { name: "Failure rate" })).toBeInTheDocument();
      expect(source.entries).toEqual(["#/analyze", "#/analyze/rollup", "#/analyze/session/s1/audit"]);

      unmount();
      const rollup = renderRouted({ hash: "#/analyze/rollup?range=all" });
      expect(await screen.findAllByRole("table", { name: "Sessions" })).not.toHaveLength(0);
      expect(screen.getByLabelText("All time")).toBeChecked();
      await canonical(rollup.source, "#/analyze/rollup?range=all");
    });

    it("Dashboard and its tab each push; Back returns to the previous tab; a tab URL opens that tab", async () => {
      const { source, user, unmount } = renderRouted({ hash: "#/analyze", profile: dashboardProfile });
      await screen.findByRole("button", { name: /Fix the loader/ });
      await user.click(screen.getByRole("tab", { name: "Dashboard" }));
      await screen.findByRole("heading", { name: "Insights across all providers" });
      const views = await screen.findByRole("tablist", { name: "Dashboard views" });
      await user.click(within(views).getByRole("tab", { name: "Compare" }));
      expect(source.entries).toEqual(["#/analyze", "#/analyze/dashboard", "#/analyze/dashboard/compare"]);
      act(() => source.back());
      await waitFor(() => expect(within(screen.getByRole("tablist", { name: "Dashboard views" })).getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true"));

      unmount();
      const opened = renderRouted({ hash: "#/analyze/dashboard/compare?range=7&unit=USD", profile: dashboardProfile });
      await waitFor(() => expect(within(screen.getAllByRole("tablist", { name: "Dashboard views" }).at(-1)!).getByRole("tab", { name: "Compare" })).toHaveAttribute("aria-selected", "true"));
      await canonical(opened.source, "#/analyze/dashboard/compare?range=7&unit=USD");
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

  // Task 3.3: the All sessions date range is in the URL (route-grammar.md §2, §7, §8).
  describe("All sessions range", () => {
    const auditCalls = (calls: string[]) => calls.filter((call) => call.startsWith("GET /api/audit"));

    it("opens from a URL with its range and asks for it, a change replaces the entry, and the stored route keeps it", async () => {
      const { source, storage, user, calls } = renderRouted({ hash: "#/analyze/rollup?provider=vscode&range=7" });
      await screen.findByRole("table", { name: "Sessions" });
      expect(screen.getByLabelText("7 days")).toBeChecked();
      expect(auditCalls(calls)).toEqual(["GET /api/audit?since=2026-10-30"]);
      await canonical(source, "#/analyze/rollup?range=7");

      await user.click(screen.getByLabelText("90 days"));

      await canonical(source, "#/analyze/rollup?range=90");
      expect(source.length).toBe(1);
      await waitFor(() => expect(storage.get("lastRoute")).toBe("#/analyze/rollup?range=90"));
      await waitFor(() => expect(auditCalls(calls).at(-1)).toBe("GET /api/audit?since=2026-08-08"));
    });

    it("a reload restores the range from the URL, and from the stored route when the URL is empty", async () => {
      const first = renderRouted({ hash: "#/analyze/rollup" });
      await screen.findByRole("table", { name: "Sessions" });
      await first.user.click(screen.getByLabelText("All time"));
      await canonical(first.source, "#/analyze/rollup?range=all");
      await waitFor(() => expect(first.storage.get("lastRoute")).toBe("#/analyze/rollup?range=all"));
      first.unmount();

      const fromUrl = renderRouted({ hash: first.source.current() });
      await screen.findByRole("table", { name: "Sessions" });
      expect(screen.getByLabelText("All time")).toBeChecked();
      expect(auditCalls(fromUrl.calls)).toEqual(["GET /api/audit"]);
      fromUrl.unmount();

      const fromStore = renderRouted({ stored: first.storage.get("lastRoute") });
      await screen.findByRole("table", { name: "Sessions" });
      expect(screen.getByLabelText("All time")).toBeChecked();
      await canonical(fromStore.source, "#/analyze/rollup?range=all");
    });

    it("opening All sessions pushes the default range, a range change replaces it, and Back goes to the view before", async () => {
      const { source, user } = renderRouted({ hash: "#/analyze" });
      await screen.findByRole("button", { name: /Fix the loader/ });
      await user.click(screen.getByRole("tab", { name: "All sessions" }));
      await screen.findByRole("table", { name: "Sessions" });
      await user.click(screen.getByLabelText("7 days"));

      expect(source.entries).toEqual(["#/analyze", "#/analyze/rollup?range=7"]);
      act(() => source.back());
      expect(await screen.findByRole("button", { name: /Fix the loader/ })).toBeInTheDocument();
      act(() => source.forward());
      await screen.findByRole("table", { name: "Sessions" });
      expect(screen.getByLabelText("7 days")).toBeChecked();
    });

    it("a value outside the choices opens 30 days and is written without it (§4.1)", async () => {
      const { source } = renderRouted({ hash: "#/analyze/rollup?range=ALL" });
      await screen.findByRole("table", { name: "Sessions" });
      expect(screen.getByLabelText("30 days")).toBeChecked();
      await canonical(source, "#/analyze/rollup");
    });
  });

  // Task 3.6: the replay model, price channel and Compare models toggle are in the URL (route-grammar.md §2, §4.2, §7, §8).
  describe("Replay options", () => {
    const replayProfile: ProductProfile = { ...dashboardProfile, features: { ...dashboardProfile.features, vendorSimulation: true, sessionReplay: true } };
    const picker = () => screen.findByLabelText("Replay on");
    const replayCalls = (calls: string[]) => calls.filter((call) => call.startsWith("GET /api/sessions/s1/replay?"));

    it("opens from a URL with its model and channel, a change replaces the entry, and the stored route keeps them", async () => {
      const { source, storage, user, calls } = renderRouted({ hash: "#/analyze/session/s1?replay=claude-sonnet-5.5&channel=copilot", profile: replayProfile });
      expect(await screen.findByRole("region", { name: "Replay summary" })).toBeInTheDocument();
      expect(await picker()).toHaveValue("claude-sonnet-5.5");
      expect(replayCalls(calls)).toHaveLength(1);
      expect(replayCalls(calls)[0]).toContain("model=claude-sonnet-5.5");
      expect(replayCalls(calls)[0]).toContain("pricing=copilot");

      await user.click(screen.getByRole("button", { name: "Compare models" }));

      await canonical(source, "#/analyze/session/s1?replay=claude-sonnet-5.5&channel=copilot&compare=1");
      expect(source.length).toBe(1);
      await waitFor(() => expect(storage.get("lastRoute")).toBe("#/analyze/session/s1?replay=claude-sonnet-5.5&channel=copilot&compare=1"));
    });

    it("a reload restores the options from the URL, and from the stored route when the URL is empty", async () => {
      const first = renderRouted({ hash: "#/analyze/session/s1", profile: replayProfile });
      await first.user.selectOptions(await picker(), "claude-haiku-5.5");
      await screen.findByRole("region", { name: "Replay summary" });
      await canonical(first.source, "#/analyze/session/s1?replay=claude-haiku-5.5");
      await waitFor(() => expect(first.storage.get("lastRoute")).toBe("#/analyze/session/s1?replay=claude-haiku-5.5"));
      first.unmount();

      const fromUrl = renderRouted({ hash: first.source.current(), profile: replayProfile });
      expect(await picker()).toHaveValue("claude-haiku-5.5");
      fromUrl.unmount();

      const fromStore = renderRouted({ stored: first.storage.get("lastRoute"), profile: replayProfile });
      expect(await picker()).toHaveValue("claude-haiku-5.5");
      await canonical(fromStore.source, "#/analyze/session/s1?replay=claude-haiku-5.5");
    });

    it("choosing a model replaces the session's entry, the options stay in the Tool audit view, and Back leaves the session", async () => {
      const { source, user } = renderRouted({ hash: "#/analyze", profile: replayProfile });
      await openS1(user);
      await user.selectOptions(await picker(), "claude-sonnet-5.5");
      await screen.findByRole("region", { name: "Replay summary" });
      expect(source.entries).toEqual(["#/analyze", "#/analyze/session/s1?replay=claude-sonnet-5.5"]);

      await user.click(screen.getByRole("tab", { name: "Tool audit" }));
      await screen.findByRole("group", { name: "Failure rate" });
      expect(source.current()).toBe("#/analyze/session/s1/audit?replay=claude-sonnet-5.5");
      await user.click(screen.getByRole("tab", { name: "Turns" }));
      expect(await picker()).toHaveValue("claude-sonnet-5.5");
      expect(await screen.findByRole("region", { name: "Replay summary" })).toBeInTheDocument();
    });

    it("a model that no vendor profile offers is dropped with the channel and the toggle, and replay is Off (§4.2)", async () => {
      const { source, calls } = renderRouted({ hash: "#/analyze/session/s1?replay=nope&channel=api&compare=1", profile: replayProfile });
      expect(await picker()).toHaveValue("");

      await canonical(source, "#/analyze/session/s1");
      expect(source.length).toBe(1);
      expect(replayCalls(calls)).toEqual([]);
    });

    it("the options of a product without session replay are dropped", async () => {
      const { source } = renderRouted({ hash: "#/analyze/session/s1?replay=claude-sonnet-5.5&compare=1", profile: dashboardProfile });
      expect(await screen.findByRole("heading", { name: "Fix the loader" })).toBeInTheDocument();

      await canonical(source, "#/analyze/session/s1");
      expect(screen.queryByLabelText("Replay on")).not.toBeInTheDocument();
    });

    it("Back restores the options of the entry before", async () => {
      const { source } = renderRouted({ hash: "#/analyze/session/s1?replay=claude-sonnet-5.5", profile: replayProfile });
      expect(await picker()).toHaveValue("claude-sonnet-5.5");
      act(() => source.push("#/analyze/session/s1?replay=claude-haiku-5.5"));
      await waitFor(() => expect(screen.getByLabelText("Replay on")).toHaveValue("claude-haiku-5.5"));

      act(() => source.back());

      await waitFor(() => expect(screen.getByLabelText("Replay on")).toHaveValue("claude-sonnet-5.5"));
    });
  });

  // Task 3.5: the Savings filters are in the URL (route-grammar.md §2, §7, §8).
  describe("Savings filters", () => {
    const extensionProfile: ProductProfile = {
      ...dashboardProfile,
      productId: "vscode-extension",
      features: { ...dashboardProfile.features, providerSelect: false, crossProviderInsights: false, settingFixes: true, openInEditor: true, projectsAndBilling: false },
    };
    const windowSelect = () => screen.findByRole("combobox", { name: "Window" });
    const filtersDone = async () => {
      await screen.findByText("Savings report ready");
    };

    it("the dashboard's Savings tab opens from a URL with its filters, a change replaces the entry, and the stored route keeps them", async () => {
      const { source, storage, user } = renderRouted({ hash: "#/analyze/dashboard/savings?days=7&only=claude-code", profile: dashboardProfile });
      expect(await windowSelect()).toHaveValue("7");
      expect(screen.getByRole("combobox", { name: "Provider" })).toHaveValue("claude-code");
      await filtersDone();

      await user.selectOptions(screen.getByRole("combobox", { name: "Prices" }), "today");
      await user.click(screen.getByRole("checkbox", { name: "Include simulated" }));

      await canonical(source, "#/analyze/dashboard/savings?pricing=today&days=7&only=claude-code&sim=1");
      expect(source.length).toBe(1);
      await waitFor(() => expect(storage.get("lastRoute")).toBe("#/analyze/dashboard/savings?pricing=today&days=7&only=claude-code&sim=1"));
    });

    it("a reload restores the filters from the URL, and from the stored route when the URL is empty", async () => {
      const first = renderRouted({ hash: "#/analyze/dashboard/savings", profile: dashboardProfile });
      await filtersDone();
      await first.user.selectOptions(screen.getByRole("combobox", { name: "Window" }), "90");
      await canonical(first.source, "#/analyze/dashboard/savings?days=90");
      await waitFor(() => expect(first.storage.get("lastRoute")).toBe("#/analyze/dashboard/savings?days=90"));
      first.unmount();

      const fromUrl = renderRouted({ hash: first.source.current(), profile: dashboardProfile });
      expect(await windowSelect()).toHaveValue("90");
      fromUrl.unmount();

      const fromStore = renderRouted({ stored: first.storage.get("lastRoute"), profile: dashboardProfile });
      expect(await windowSelect()).toHaveValue("90");
      await canonical(fromStore.source, "#/analyze/dashboard/savings?days=90");
    });

    it("opening the tab pushes it with the defaults, a filter change replaces it, and Back goes to the tab before", async () => {
      const { source, user } = renderRouted({ hash: "#/analyze/dashboard", profile: dashboardProfile });
      const views = await screen.findByRole("tablist", { name: "Dashboard views" });
      await user.click(within(views).getByRole("tab", { name: "Savings" }));
      await filtersDone();
      await user.selectOptions(screen.getByRole("combobox", { name: "Window" }), "7");

      expect(source.entries).toEqual(["#/analyze/dashboard", "#/analyze/dashboard/savings?days=7"]);
      act(() => source.back());
      await waitFor(() => expect(within(screen.getByRole("tablist", { name: "Dashboard views" })).getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true"));
      act(() => source.forward());
      expect(await windowSelect()).toHaveValue("7");
    });

    it("an `only` that no provider offers shows all providers and is dropped from the URL (§4.2)", async () => {
      const { source } = renderRouted({ hash: "#/analyze/dashboard/savings?only=nope&days=7", profile: dashboardProfile });
      expect(await windowSelect()).toHaveValue("7");
      expect(screen.getByRole("combobox", { name: "Provider" })).toHaveValue("");
      await canonical(source, "#/analyze/dashboard/savings?days=7");
      expect(source.length).toBe(1);
    });

    it("the extension's Savings view opens from a URL with its filters, and a change replaces the entry", async () => {
      const { source, user } = renderRouted({ hash: "#/analyze/savings?days=90&only=claude-code", profile: extensionProfile });
      expect(await windowSelect()).toHaveValue("90");
      await filtersDone();
      // No Provider filter in the extension: `only` has no use there.
      expect(screen.queryByRole("combobox", { name: "Provider" })).not.toBeInTheDocument();
      await canonical(source, "#/analyze/savings?days=90");

      await user.selectOptions(screen.getByRole("combobox", { name: "Prices" }), "today");

      await canonical(source, "#/analyze/savings?pricing=today&days=90");
      expect(source.length).toBe(1);
    });

    it("the extension restores the stored Savings view with its filters", async () => {
      const { source } = renderRouted({ stored: "#/analyze/savings?days=7", profile: extensionProfile });
      expect(await windowSelect()).toHaveValue("7");
      await canonical(source, "#/analyze/savings?days=7");
    });
  });

  // Task 3.4: the dashboard's range, cost basis, list box selections, tab
  // filters and Billing's month are in the route on both hosts; each host's
  // profile says which tabs it offers (route-grammar.md §10).
  describe("Dashboard state", () => {
    const extensionDashboard: ProductProfile = {
      ...dashboardProfile,
      productId: "vscode-extension",
      features: { ...dashboardProfile.features, providerSelect: false, crossProviderInsights: false, settingFixes: true, openInEditor: true, projectsAndBilling: false },
    };
    const views = () => screen.findByRole("tablist", { name: "Dashboard views" });
    const tabNames = async () => within(await views()).getAllByRole("tab").map((tab) => tab.textContent?.trim());
    const basis = (label: string) => within(screen.getByRole("group", { name: "Cost basis for totals" })).getByLabelText(label);

    it("the standalone dashboard offers every tab and opens from a URL with its range, basis, selections and Compare filters", async () => {
      const hash = "#/analyze/dashboard/compare?range=7&basis=billed&versus=last-year&f.project=portal";
      const { source, calls, user } = renderRouted({ hash, profile: dashboardProfile });
      expect(await tabNames()).toEqual(["Overview", "Cost over time", "Compare", "Project", "Billing", "Savings"]);
      expect(await screen.findByRole("combobox", { name: "Compare with" })).toHaveValue("last-year");
      expect(screen.getByLabelText("7 days")).toBeChecked();
      expect(screen.getByRole("listitem", { name: "Project: Customer portal" })).toBeInTheDocument();
      expect(calls.filter((call) => call.startsWith("GET /api/insights"))).toEqual(["GET /api/insights?since=2026-10-30&limit=200"]);
      await canonical(source, hash);
      expect(source.length).toBe(1);

      // The basis control shows on Overview; switching tabs keeps it.
      await user.click(within(await views()).getByRole("tab", { name: "Overview" }));
      expect(source.current()).toBe("#/analyze/dashboard?range=7&basis=billed&f.project=portal");
      await waitFor(() => expect(basis("Billed")).toBeChecked());
    });

    it("a tab pushes, a filter replaces, a range replaces and starts over, and Back restores the tab before it", async () => {
      const { source, user } = renderRouted({ hash: "#/analyze/dashboard?range=7&f.project=portal", profile: dashboardProfile });
      await user.click(within(await views()).getByRole("tab", { name: "Cost over time" }));
      await screen.findByRole("group", { name: "Total cost" });
      await user.click(screen.getByLabelText("USD"));
      expect(source.entries).toEqual(["#/analyze/dashboard?range=7&f.project=portal", "#/analyze/dashboard/cost-over-time?range=7&unit=USD&f.project=portal"]);

      await user.click(screen.getByLabelText("90 days"));
      expect(source.entries).toEqual(["#/analyze/dashboard?range=7&f.project=portal", "#/analyze/dashboard?range=90"]);
      await waitFor(() => expect(within(screen.getByRole("tablist", { name: "Dashboard views" })).getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true"));
      expect(screen.queryByRole("listitem", { name: /^Project:/ })).not.toBeInTheDocument();

      act(() => source.back());
      expect(await screen.findByRole("listitem", { name: "Project: Customer portal" })).toBeInTheDocument();
      expect(screen.getByLabelText("7 days")).toBeChecked();
    });

    it("a reload restores the standalone dashboard from the URL, and from the stored route when the URL is empty", async () => {
      const first = renderRouted({ hash: "#/analyze/dashboard/billing", profile: dashboardProfile });
      await first.user.selectOptions(await screen.findByRole("combobox", { name: "Period" }), "2026-09");
      await canonical(first.source, "#/analyze/dashboard/billing?month=2026-09");
      await waitFor(() => expect(first.storage.get("lastRoute")).toBe("#/analyze/dashboard/billing?month=2026-09"));
      first.unmount();

      const fromUrl = renderRouted({ hash: first.source.current(), profile: dashboardProfile });
      expect(await screen.findByRole("combobox", { name: "Period" })).toHaveValue("2026-09");
      fromUrl.unmount();

      const fromStore = renderRouted({ stored: first.storage.get("lastRoute"), profile: dashboardProfile });
      expect(await screen.findByRole("combobox", { name: "Period" })).toHaveValue("2026-09");
      await canonical(fromStore.source, "#/analyze/dashboard/billing?month=2026-09");
    });

    it("the extension's dashboard offers Overview, Cost over time and Compare, with its state from the URL and from the stored route", async () => {
      const hash = "#/analyze/dashboard/compare?range=7&versus=last-year";
      const fromUrl = renderRouted({ hash, profile: extensionDashboard });
      expect(await tabNames()).toEqual(["Overview", "Cost over time", "Compare"]);
      expect(await screen.findByRole("combobox", { name: "Compare with" })).toHaveValue("last-year");
      expect(screen.getByLabelText("7 days")).toBeChecked();
      await canonical(fromUrl.source, hash);
      fromUrl.unmount();

      const fromStore = renderRouted({ stored: hash, profile: extensionDashboard });
      expect(await screen.findByRole("combobox", { name: "Compare with" })).toHaveValue("last-year");
      await canonical(fromStore.source, hash);
    });

    it("on the extension, a Billing URL opens Overview and keeps the range (§4.2)", async () => {
      const { source } = renderRouted({ hash: "#/analyze/dashboard/billing?range=7&month=2026-09", profile: extensionDashboard });
      await waitFor(() => expect(within(screen.getByRole("tablist", { name: "Dashboard views" })).getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true"));
      expect(screen.getByLabelText("7 days")).toBeChecked();
      await canonical(source, "#/analyze/dashboard?range=7");
      expect(source.length).toBe(1);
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
    // Analyze and Learn are radios; the center views are tabs.
    const CENTER_VIEWS = ["Turns", "Dashboard"];
    const control = (name: string) => (CENTER_VIEWS.includes(name) ? screen.getByRole("tab", { name }) : screen.getByLabelText(name));
    const isOn = (name: string) =>
      CENTER_VIEWS.includes(name) ? expect(control(name)).toHaveAttribute("aria-selected", "true") : expect(control(name)).toBeChecked();
    for (const held of STARTUP) {
      for (const action of ACTIONS) {
        it(`${action.name} shows at once when ${held} answers just before the click`, async () => {
          let release: () => void = () => undefined;
          const gate = new Promise<void>((resolve) => (release = resolve));
          const { source, container } = renderRouted({ hash: action.from, gate: (request) => (request === held ? gate : undefined) });
          await waitFor(() => control(action.ready));
          // Click on the answer's first DOM change (a microtask after its
          // commit, before its effects), or soon after if it changes nothing.
          const actEnvironment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
          actEnvironment.IS_REACT_ACT_ENVIRONMENT = false;
          await new Promise<void>((resolve) => {
            const click = () => {
              observer.disconnect();
              clearTimeout(timer);
              fireEvent.click(control(action.click));
              resolve();
            };
            const observer = new MutationObserver(click);
            const timer = setTimeout(click, 200);
            observer.observe(container, { subtree: true, childList: true, attributes: true, characterData: true });
            release();
          });
          actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
          isOn(action.shows);
          await canonical(source, action.url);
          isOn(action.shows);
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
      await waitFor(() => expect(screen.getByRole("tab", { name: "Tools" })).toHaveAttribute("aria-selected", "true"));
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

  // Task 2.4: the webview has no browser Back, so its header has a button.
  describe("the header's Back control", () => {
    // Scoped to the header: the dashboard has a Back of its own for selections.
    const backButton = () => within(document.querySelector<HTMLElement>("header.nav")!).queryByRole("button", { name: "Back" });

    it.skipIf(backControl)("the standalone app has none: the browser's Back does that", async () => {
      renderRouted({ hash: "#/analyze/session/s1" });
      await screen.findByRole("heading", { name: "Fix the loader" });
      expect(backButton()).not.toBeInTheDocument();
    });

    it.skipIf(!backControl)("is disabled at the first entry, enabled after navigating, and walks back step by step", async () => {
      const { source, user } = renderRouted({ profile: dashboardProfile });
      await screen.findByRole("button", { name: "Cache Basics" });
      expect(backButton()).toBeDisabled();
      await user.click(screen.getByLabelText("Analyze"));
      expect(backButton()).toBeEnabled();
      await openS1(user);
      await user.click(turnRows()[2]!);
      await user.click(screen.getByRole("tab", { name: "Dashboard" }));
      const views = await screen.findByRole("tablist", { name: "Dashboard views" });
      await user.click(within(views).getByRole("tab", { name: "Compare" }));
      await canonical(source, "#/analyze/dashboard/compare");
      expect(source.entries).toEqual(["#/learn", "#/analyze", "#/analyze/session/s1/turn/2", "#/analyze/dashboard", "#/analyze/dashboard/compare"]);

      // Each click is the previous entry, as the browser's Back is.
      await user.click(backButton()!);
      await canonical(source, "#/analyze/dashboard");
      await user.click(backButton()!);
      await canonical(source, "#/analyze/session/s1/turn/2");
      expect(await explanation("Runs the tests.")).toBeInTheDocument();
      expect(turnRows()[2]).toHaveAttribute("aria-selected", "true");
      await user.click(backButton()!);
      await canonical(source, "#/analyze");
      expect(await screen.findByRole("button", { name: /Fix the loader/ })).toBeInTheDocument();
      expect(backButton()).toBeEnabled();
      await user.click(backButton()!);
      await canonical(source, "#/learn");
      expect(screen.getByLabelText("Learn")).toBeChecked();
      expect(backButton()).toBeDisabled();
    });

    it.skipIf(!backControl)("a replace does not enable it", async () => {
      const { user } = renderRouted({ hash: "#/analyze/session/s1" });
      await screen.findByRole("heading", { name: "Fix the loader" });
      await user.click(turnRows()[1]!);
      await user.click(screen.getByRole("tab", { name: "Tools" }));
      expect(backButton()).toBeDisabled();
    });

    it.skipIf(!backControl)("closing an inspector and Back take one step each, not two", async () => {
      const { source, user } = renderRouted({ hash: "#/analyze/session/s1/turn/1" });
      await explanation("Edits the loader.");
      await user.click(screen.getByRole("button", { name: "Inspect request/response" }));
      await screen.findByRole("button", { name: /back to session/i });
      await user.click(screen.getByRole("button", { name: /back to session/i }));
      await canonical(source, "#/analyze/session/s1/turn/1");
      expect(source.length).toBe(2);
      expect(backButton()).toBeDisabled();
      await user.click(screen.getByRole("button", { name: "Inspect request/response" }));
      await screen.findByRole("button", { name: /back to session/i });
      await user.click(backButton()!);
      await canonical(source, "#/analyze/session/s1/turn/1");
      expect(screen.queryByRole("button", { name: /back to session/i })).not.toBeInTheDocument();
    });

    it.skipIf(!backControl)("is disabled again on a rebuilt page: the history restarts with the restored route", async () => {
      const first = renderRouted({ hash: "#/analyze" });
      await screen.findByRole("button", { name: /Fix the loader/ });
      await openS1(first.user);
      expect(backButton()).toBeEnabled();
      await waitFor(() => expect(first.storage.get("lastRoute")).toBe("#/analyze/session/s1"));
      first.unmount();
      renderRoutedIn({ storage: first.storage, backControl });
      expect(await screen.findByRole("heading", { name: "Fix the loader" })).toBeInTheDocument();
      expect(backButton()).toBeDisabled();
    });

    // 6373cf94's class of bug: an effect of the render that saw an answer
    // runs after a click has moved the route.
    it.skipIf(!backControl)("a click as /api/product answers is kept, with two entries of history", async () => {
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => (release = resolve));
      // The host has no Billing tab: the render that sees the answer will
      // want to replace this entry with the Dashboard's start, unless the
      // click has moved the route on by then.
      const noBilling = { ...dashboardProfile, features: { ...dashboardProfile.features, projectsAndBilling: false } };
      const { source, container } = renderRouted({ hash: "#/learn", profile: noBilling, gate: (request) => (request === "GET /api/product" ? gate : undefined) });
      await screen.findByLabelText("Analyze");
      act(() => source.push("#/analyze/dashboard/billing"));
      await waitFor(() => expect(backButton()).toBeEnabled());
      const actEnvironment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
      actEnvironment.IS_REACT_ACT_ENVIRONMENT = false;
      await new Promise<void>((resolve) => {
        const click = () => {
          observer.disconnect();
          clearTimeout(timer);
          fireEvent.click(backButton()!);
          resolve();
        };
        const observer = new MutationObserver(click);
        const timer = setTimeout(click, 200);
        observer.observe(container, { subtree: true, childList: true, attributes: true, characterData: true });
        release();
      });
      actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
      expect(screen.getByLabelText("Learn")).toBeChecked();
      await canonical(source, "#/learn");
      expect(screen.getByLabelText("Learn")).toBeChecked();
      expect(source.entries).toEqual(["#/learn", "#/analyze/dashboard/billing"]);
      expect(backButton()).toBeDisabled();
    });
  });
});
