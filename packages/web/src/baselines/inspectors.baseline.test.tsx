// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the turn inspector, the system prompt
// inspector and the session's Tools and System prompt tabs. Must stay green
// through phases 2 and 3 (routes, feature split), so it asserts visible
// content only and reaches each view by user actions. The inspectors'
// expectations are shared with the feature's own mount (phase 3).
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import {
  PROMPT_TEXT,
  detail,
  expectNothingCaptured,
  expectOtherRoundWithEncryptedReasoning,
  expectPrettyAndRawFormats,
  expectPromptLoadFailure,
  expectPromptStructureInReadableFormat,
  expectSectionDescribedWhenPicked,
  expectTurnInspectorRoundZero,
  full,
  summary,
} from "../test-support/inspectors-expectations.js";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes } from "./baseline-app.js";

async function openSession(session: Session = full, extra = {}) {
  const app = renderBaselineApp({
    routes: standaloneBaselineRoutes({ "/api/sessions": [summary], "/api/sessions/s1": session, "/api/sessions/s1/turns/0": detail, "/api/sessions/s1/system-prompt": PROMPT_TEXT, ...extra }),
  });
  await app.user.click(await screen.findByLabelText("Analyze"));
  await app.user.click(await screen.findByRole("button", { name: /Fix the flaky test/ }));
  await screen.findByRole("heading", { name: "Fix the flaky test" });
  return app;
}

describe("baseline: inspectors and session tabs", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(resetBaselineApp);

  describe("turn inspector", () => {
    async function openInspector(session: Session = full) {
      const app = await openSession(session);
      await app.user.click(screen.getByRole("button", { name: "Inspect request/response" }));
      return app;
    }

    it("shows the user message, the rounds, and round 0's request and response", async () => {
      await openInspector();

      await expectTurnInspectorRoundZero();
    });

    it("moves to another round, where withheld reasoning is said to be encrypted and not shown", async () => {
      const { user } = await openInspector();

      await expectOtherRoundWithEncryptedReasoning(user);
    });

    it("offers Pretty and Raw, with Pretty chosen", async () => {
      const { user } = await openInspector();

      await expectPrettyAndRawFormats(user);
    });

    it("goes back to the session with Back and with Escape", async () => {
      const { user } = await openInspector();
      await screen.findByText("Request · round 0");

      await user.click(screen.getByRole("button", { name: "← Back to session" }));
      expect(screen.queryByRole("heading", { name: "Turn 1 inspector" })).not.toBeInTheDocument();
      expect(screen.getByText("Turn 0 · why")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Inspect request/response" }));
      await screen.findByRole("heading", { name: "Turn 1 inspector" });
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("heading", { name: "Turn 1 inspector" })).not.toBeInTheDocument();
    });

    it("says that nothing was captured when the session logged no usage data, instead of showing an empty turn", async () => {
      await openInspector({ ...full, usageDataAvailable: false });

      await expectNothingCaptured();
    });
  });

  describe("session tabs", () => {
    it("shows the Tools tab: every tool, whether it was loaded, and in how many turns it was used", async () => {
      const { user } = await openSession();

      await user.click(screen.getByRole("tab", { name: "Tools" }));

      expect(screen.getByText("Tools: loaded vs. used")).toBeInTheDocument();
      expect(screen.getAllByRole("img", { name: /^(Loaded|Not loaded)$/ }).map((dot) => dot.getAttribute("aria-label"))).toEqual(["Loaded", "Loaded", "Not loaded"]);
      expect(screen.getByTitle("Used in 1 turn")).toHaveTextContent("1");
      expect(screen.getAllByTitle("Not invoked")).toHaveLength(2);
      expect(["read_file", "run_in_terminal", "browser_click"].map((name) => screen.getByText(name))).toHaveLength(3);
    });

    it("says that no tool inventory was captured, not that no tools were loaded", async () => {
      const { user } = await openSession({ ...full, toolInventory: [] });

      await user.click(screen.getByRole("tab", { name: "Tools" }));

      expect(screen.getByText("No tool inventory captured for this session.")).toBeInTheDocument();
    });

    it("shows the System prompt tab's breakdown, with an estimate marked and an unknown size as a dash", async () => {
      const { user } = await openSession();

      await user.click(screen.getByRole("tab", { name: "System prompt" }));

      expect(screen.getByText("System prompt breakdown")).toBeInTheDocument();
      expect(screen.getByText("Built-in instructions").nextSibling).toHaveTextContent("~4,000");
      expect(screen.getByText("AGENTS.md").nextSibling).toHaveTextContent("1,000");
      expect(screen.getByText("Skills").nextSibling).toHaveTextContent("—");
    });

    it("says that no prompt artifacts were captured when the breakdown is empty", async () => {
      const { user } = await openSession({ ...full, systemPrompt: [] });

      await user.click(screen.getByRole("tab", { name: "System prompt" }));

      expect(screen.getByText("No prompt artifacts captured for this session — enable agentDebugLog.fileLogging.enabled and reload VS Code.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Open system prompt inspector" })).not.toBeInTheDocument();
    });
  });

  describe("system prompt inspector", () => {
    async function openPromptInspector(extra = {}) {
      const app = await openSession(full, extra);
      await app.user.click(screen.getByRole("tab", { name: "System prompt" }));
      await app.user.click(screen.getByRole("button", { name: "Open system prompt inspector" }));
      return app;
    }

    it("lists the prompt's structure and shows its text in the Readable format", async () => {
      await openPromptInspector();

      await expectPromptStructureInReadableFormat();
    });

    it("describes a section when it is picked, and says whether the description is sourced", async () => {
      const { user } = await openPromptInspector();

      await expectSectionDescribedWhenPicked(user);
    });

    it("says it could not load the prompt, and why, when none was captured", async () => {
      await openPromptInspector({
        "/api/sessions/s1/system-prompt": () => {
          throw new Error("no prompt");
        },
      });

      await expectPromptLoadFailure();
    });
  });
});
