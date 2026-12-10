// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 task 2.3: the VS Code webview restores the route. The page is
// destroyed whenever the panel is hidden and rebuilt when it is shown, so the
// last route is kept in the webview's own state (getState/setState) and the
// extension's commands navigate through the route. App.routes.test.tsx runs
// the route behaviors in this host too; these cases are the webview's own.
import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProductProfile } from "@agent-cost-analyzer/domain";
import { resetApiTransport } from "./api-client/current-transport.js";
import { resetHostCapabilities } from "./host/current-host-capabilities.js";
import { resetViewStateStorage } from "./state/current-view-state-storage.js";
import { webviewViewStateStorage } from "./state/view-state-storage.js";
import { canonical, explanation, openS1, renderRouted, turnRows, type RoutedOptions } from "./test-support/routed-app.js";
import { fakeWebviewState } from "./test-support/route-hosts.js";

// The extension's profile: no provider select, three dashboard tabs, Savings
// as a view of its own (route-grammar.md §6).
const extensionProfile: ProductProfile = {
  productId: "vscode-extension",
  displayName: "AI Credits Analyzer",
  version: "1.0.0",
  features: {
    providerSelect: false,
    crossProviderInsights: false,
    settingFixes: true,
    openInEditor: true,
    sessionSidebar: true,
    vendorSimulation: false,
    costAnalysis: true,
    projectsAndBilling: false,
    sessionReplay: false,
    savingsReport: true,
    monthlyAllowance: false,
  },
};

// One webview's state across page rebuilds.
function webview() {
  const persistence = fakeWebviewState();
  const storage = () => webviewViewStateStorage(persistence);
  // The page the webview starts has no address: the route starts empty and
  // only the stored route can fill it.
  return { persistence, render: (options: RoutedOptions = {}) => renderRouted({ storage: storage(), ...options }) };
}

describe("the webview restores the route", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    resetApiTransport();
    resetHostCapabilities();
    resetViewStateStorage();
  });

  describe("rebuild after hide and show", () => {
    it("the same session and turn show again, with the right pane", async () => {
      const host = webview();
      const first = host.render();
      await first.user.click(await screen.findByLabelText("Analyze"));
      await openS1(first.user);
      await first.user.click(turnRows()[2]!);
      await canonical(first.source, "#/analyze/session/s1/turn/2");
      await waitFor(() => expect(first.storage.get("lastRoute")).toBe("#/analyze/session/s1/turn/2"));
      first.unmount();

      const second = host.render();
      expect(await screen.findByRole("heading", { name: "Fix the loader" })).toBeInTheDocument();
      expect(await explanation("Runs the tests.")).toBeInTheDocument();
      expect(turnRows()[2]).toHaveAttribute("aria-selected", "true");
      expect(second.source.entries).toEqual(["#/analyze/session/s1/turn/2"]);
    });

    it("a Learn scenario shows again", async () => {
      const host = webview();
      const first = host.render({ hash: "#/learn/scenario/cache-basics/turn/1" });
      expect(await explanation("Second scenario turn.")).toBeInTheDocument();
      await waitFor(() => expect(first.storage.get("lastRoute")).toBe("#/learn/scenario/cache-basics/turn/1"));
      first.unmount();

      host.render();
      expect(await explanation("Second scenario turn.")).toBeInTheDocument();
    });

    it("starts in Learn when nothing was stored", async () => {
      const { source } = webview().render();
      expect(await screen.findByRole("button", { name: "Cache Basics" })).toBeInTheDocument();
      await canonical(source, "#/learn");
    });

    it("keeps the webview's other saved state when it writes the route", async () => {
      const host = webview();
      host.persistence.setState({ turnColumns: ["cost"] });
      const { storage } = host.render({ hash: "#/analyze" });
      await waitFor(() => expect(storage.get("lastRoute")).toBe("#/analyze"));
      expect(host.persistence.getState()).toEqual({ turnColumns: ["cost"], lastRoute: "#/analyze" });
    });

    it("ignores a stored value that is not its own canonical form", async () => {
      const { source } = webview().render({ stored: "#/analyze/session/s1?provider=vscode" });
      expect(await screen.findByRole("button", { name: "Cache Basics" })).toBeInTheDocument();
      await canonical(source, "#/learn");
    });

    it("writes the stored route only after the product profile settles", async () => {
      let settle: (profile: ProductProfile) => void = () => undefined;
      const profile = new Promise<ProductProfile>((resolve) => (settle = resolve));
      const { source, storage } = webview().render({ stored: "#/analyze/dashboard/billing", profile });
      await screen.findByRole("heading", { name: "Insights across all providers" });
      expect(storage.get("lastRoute")).toBe("#/analyze/dashboard/billing");
      expect(source.current()).toBe("#/analyze/dashboard/billing");
      await act(async () => settle(extensionProfile));
      await canonical(source, "#/analyze/dashboard");
      await waitFor(() => expect(storage.get("lastRoute")).toBe("#/analyze/dashboard"));
    });
  });

  describe("the extension's capabilities apply to the restored route", () => {
    it("a stored tab the extension lacks opens Overview", async () => {
      const { source, storage } = webview().render({ stored: "#/analyze/dashboard/billing", profile: extensionProfile });
      await canonical(source, "#/analyze/dashboard");
      expect(source.length).toBe(1);
      await waitFor(() => expect(storage.get("lastRoute")).toBe("#/analyze/dashboard"));
    });

    it("a stored Savings tab becomes the Savings view", async () => {
      const { source, storage } = webview().render({ stored: "#/analyze/dashboard/savings", profile: extensionProfile });
      await canonical(source, "#/analyze/savings");
      await waitFor(() => expect(storage.get("lastRoute")).toBe("#/analyze/savings"));
    });

    it("a stored tab the extension has stays", async () => {
      const { source } = webview().render({ stored: "#/analyze/dashboard/compare", profile: extensionProfile });
      await screen.findByRole("heading", { name: "Insights across all providers" });
      await canonical(source, "#/analyze/dashboard/compare");
    });
  });

  describe("selectSession wins over the stored route", () => {
    const stored = "#/analyze/session/s2";

    it("after the page has loaded", async () => {
      const { source, storage, emit } = webview().render({ stored });
      expect(await screen.findByRole("heading", { name: "Write the docs" })).toBeInTheDocument();
      await canonical(source, stored);
      emit({ sessionId: "s1", tab: "tools" });
      expect(await screen.findByRole("heading", { name: "Fix the loader" })).toBeInTheDocument();
      expect(source.entries).toEqual([stored, "#/analyze/session/s1?pane=tools"]);
      await waitFor(() => expect(storage.get("lastRoute")).toBe("#/analyze/session/s1?pane=tools"));
    });

    it("before the product profile and the log sources have loaded", async () => {
      let settle: (profile: ProductProfile) => void = () => undefined;
      const profile = new Promise<ProductProfile>((resolve) => (settle = resolve));
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => (release = resolve));
      const { source, storage, emit, calls } = webview().render({
        stored,
        profile,
        gate: (request) => (request === "GET /api/log-providers" ? held : undefined),
      });
      emit({ sessionId: "s1" });
      expect(source.entries).toEqual([stored, "#/analyze/session/s1"]);
      // Nothing is stored until the profile settles, so the stored route stays
      // the stored one and the event's target is not overwritten by it.
      expect(storage.get("lastRoute")).toBe(stored);
      await act(async () => {
        settle(extensionProfile);
        release();
      });
      expect(await screen.findByRole("heading", { name: "Fix the loader" })).toBeInTheDocument();
      expect(source.entries).toEqual([stored, "#/analyze/session/s1"]);
      await waitFor(() => expect(storage.get("lastRoute")).toBe("#/analyze/session/s1"));
      expect(calls).toContain("GET /api/sessions/s1");
    });

    it("on a page rebuilt for the command while another view was stored", async () => {
      const host = webview();
      const earlier = host.render({ stored: "#/analyze/rollup" });
      await screen.findByRole("table", { name: "Sessions" });
      earlier.unmount();
      // The host held the message until the page spoke, then posts it.
      const rebuilt = host.render();
      rebuilt.emit({ sessionId: "s1", view: "session-audit" });
      await canonical(rebuilt.source, "#/analyze/session/s1/audit");
      expect(rebuilt.source.entries).toEqual(["#/analyze/rollup", "#/analyze/session/s1/audit"]);
      await waitFor(() => expect(rebuilt.storage.get("lastRoute")).toBe("#/analyze/session/s1/audit"));
    });

    it("a Learn scenario named by the event opens in Learn", async () => {
      const { source, emit } = webview().render({ stored });
      await screen.findByRole("heading", { name: "Write the docs" });
      emit({ sessionId: "cache-basics", mode: "learn" });
      expect(await explanation("First scenario turn.")).toBeInTheDocument();
      expect(source.current()).toBe("#/learn/scenario/cache-basics");
    });
  });

  // A host event that lands between the render that saw /api/product answer
  // and that render's effects (the shape of 6373cf94's startup click): the
  // canonical-form effect must not write the restored route over it.
  describe("a host event as the product profile answers", () => {
    // A route the extension's profile normalizes: that is what the effect of
    // the render that saw the answer would write over a newer route.
    const stored = "#/analyze/dashboard/billing";

    async function deliverAsProfileAnswers(deliver: (api: ReturnType<typeof renderRouted>) => void) {
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const api = webview().render({ stored, profile: extensionProfile, gate: (request) => (request === "GET /api/product" ? gate : undefined) });
      await screen.findByRole("heading", { name: "Insights across all providers" });
      const actEnvironment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
      actEnvironment.IS_REACT_ACT_ENVIRONMENT = false;
      await new Promise<void>((resolve) => {
        const fire = () => {
          observer.disconnect();
          clearTimeout(timer);
          deliver(api);
          resolve();
        };
        const observer = new MutationObserver(fire);
        const timer = setTimeout(fire, 200);
        observer.observe(api.container, { subtree: true, childList: true, attributes: true, characterData: true });
        release();
      });
      actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
      return api;
    }

    it("selectSession keeps its session", async () => {
      const { source, storage } = await deliverAsProfileAnswers(({ emitEventNow }) => emitEventNow("selectSession", { sessionId: "s1", tab: "tools" }));
      expect(await screen.findByRole("heading", { name: "Fix the loader" })).toBeInTheDocument();
      await canonical(source, "#/analyze/session/s1?pane=tools");
      await waitFor(() => expect(storage.get("lastRoute")).toBe("#/analyze/session/s1?pane=tools"));
      expect(source.entries).toEqual([stored, "#/analyze/session/s1?pane=tools"]);
    });

    it("openLearn leaves a stored Learn scenario alone", async () => {
      const learn = "#/learn/scenario/cache-basics/turn/1";
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const { source, container, emitEventNow } = webview().render({ stored: learn, profile: extensionProfile, gate: (request) => (request === "GET /api/product" ? gate : undefined) });
      await explanation("Second scenario turn.");
      const actEnvironment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
      actEnvironment.IS_REACT_ACT_ENVIRONMENT = false;
      await new Promise<void>((resolve) => {
        const fire = () => {
          observer.disconnect();
          clearTimeout(timer);
          emitEventNow("openLearn");
          resolve();
        };
        const observer = new MutationObserver(fire);
        const timer = setTimeout(fire, 200);
        observer.observe(container, { subtree: true, childList: true, attributes: true, characterData: true });
        release();
      });
      actEnvironment.IS_REACT_ACT_ENVIRONMENT = true;
      await canonical(source, learn);
      expect(source.entries).toEqual([learn]);
    });

    it("openLearn keeps Learn", async () => {
      const { source, storage } = await deliverAsProfileAnswers(({ emitEventNow }) => emitEventNow("openLearn"));
      expect(await screen.findByLabelText("Learn")).toBeChecked();
      await canonical(source, "#/learn");
      await waitFor(() => expect(storage.get("lastRoute")).toBe("#/learn"));
      expect(screen.getByLabelText("Learn")).toBeChecked();
      expect(source.entries).toEqual([stored, "#/learn"]);
    });
  });

  describe("the openLearn host event (Open Learn mode)", () => {
    it("goes to Learn from a stored Analyze session", async () => {
      const { source, storage, emitEvent } = webview().render({ stored: "#/analyze/session/s1/turn/1" });
      await screen.findByRole("heading", { name: "Fix the loader" });
      emitEvent("openLearn");
      expect(await screen.findByLabelText("Learn")).toBeChecked();
      await canonical(source, "#/learn");
      expect(source.entries).toEqual(["#/analyze/session/s1/turn/1", "#/learn"]);
      await waitFor(() => expect(storage.get("lastRoute")).toBe("#/learn"));
    });

    it("goes to Learn from the stored dashboard, even before the page has loaded", async () => {
      let settle: (profile: ProductProfile) => void = () => undefined;
      const profile = new Promise<ProductProfile>((resolve) => (settle = resolve));
      const { source, emitEvent } = webview().render({ stored: "#/analyze/dashboard/compare", profile });
      emitEvent("openLearn");
      expect(source.current()).toBe("#/learn");
      await act(async () => settle(extensionProfile));
      expect(await screen.findByLabelText("Learn")).toBeChecked();
      expect(source.entries).toEqual(["#/analyze/dashboard/compare", "#/learn"]);
    });

    it("leaves an open scenario alone: its turn and pane stay, and no history entry is written", async () => {
      const { source, emitEvent } = webview().render({ stored: "#/learn/scenario/cache-basics/turn/1" });
      expect(await explanation("Second scenario turn.")).toBeInTheDocument();
      emitEvent("openLearn");
      emitEvent("openLearn");
      expect(source.entries).toEqual(["#/learn/scenario/cache-basics/turn/1"]);
      expect(screen.getByLabelText("Learn")).toBeChecked();
      expect(screen.getByText("Second scenario turn.")).toBeInTheDocument();
    });

    it("leaves the Learn list alone, with no new history entry", async () => {
      const { source, emitEvent } = webview().render();
      await screen.findByRole("button", { name: "Cache Basics" });
      await canonical(source, "#/learn");
      emitEvent("openLearn");
      expect(source.entries).toEqual(["#/learn"]);
      expect(screen.getByLabelText("Learn")).toBeChecked();
    });

    it("on a page rebuilt with a stored Analyze view, goes to Learn", async () => {
      const host = webview();
      const earlier = host.render({ stored: "#/analyze/session/s1/turn/1" });
      await screen.findByRole("heading", { name: "Fix the loader" });
      earlier.unmount();
      const rebuilt = host.render();
      rebuilt.emitEvent("openLearn");
      expect(await screen.findByLabelText("Learn")).toBeChecked();
      await canonical(rebuilt.source, "#/learn");
      expect(rebuilt.source.entries).toEqual(["#/analyze/session/s1/turn/1", "#/learn"]);
    });

    it("on a page rebuilt with a stored Learn scenario, restores it and leaves it", async () => {
      const host = webview();
      const earlier = host.render({ stored: "#/learn/scenario/cache-basics/turn/1" });
      expect(await explanation("Second scenario turn.")).toBeInTheDocument();
      earlier.unmount();
      const rebuilt = host.render();
      rebuilt.emitEvent("openLearn");
      expect(await explanation("Second scenario turn.")).toBeInTheDocument();
      expect(rebuilt.source.entries).toEqual(["#/learn/scenario/cache-basics/turn/1"]);
    });

    it("closes what belonged to Analyze, such as the advice dialog", async () => {
      const { emit, emitEvent } = webview().render({ stored: "#/analyze" });
      await screen.findByRole("button", { name: /Fix the loader/ });
      emit({ sessionId: "s1", adviceDialog: true });
      expect(await screen.findByRole("dialog")).toBeInTheDocument();
      emitEvent("openLearn");
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    });
  });
});
