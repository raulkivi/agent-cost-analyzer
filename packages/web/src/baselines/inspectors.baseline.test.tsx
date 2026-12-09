// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0 behavior baseline: the turn inspector, the system prompt
// inspector and the session's Tools and System prompt tabs. Must stay green
// through phases 2 and 3 (routes, feature split), so it asserts visible
// content only and reaches each view by user actions.
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Session, TurnInspectorDetail } from "@agent-cost-analyzer/domain";
import { makeTurn } from "../test-support/turn-fixture.js";
import { renderBaselineApp, resetBaselineApp, standaloneBaselineRoutes } from "./baseline-app.js";

const PROMPT_TEXT = "Intro text.\n<securityRequirements>Follow OWASP.</securityRequirements>\n<skills><skill><name>graphify</name><description>Graph things.</description></skill></skills>";

const detail: TurnInspectorDetail = {
  turnIndex: 0,
  userMessage: [{ kind: "text", text: "Fix the flaky test." }],
  rounds: [
    {
      request: {
        index: 0,
        addedMessages: [{ kind: "text", text: "system: you are an agent" }, { placeholder: true, kind: "file", sizeBytes: 7168 }],
        toolCalls: [{ name: "read_file", args: [{ kind: "text", text: "src/foo.ts" }], result: [{ placeholder: true, kind: "file", path: "src/foo.ts", sizeBytes: 14540 }] }],
      },
      response: { index: 0, response: [{ kind: "text", text: "I read the file." }], reasoning: [{ kind: "text", text: "Let me check the file first." }] },
    },
    {
      request: { index: 1, addedMessages: [{ kind: "text", text: "tool result" }], toolCalls: [] },
      response: { index: 1, response: [{ kind: "text", text: "Done." }], reasoning: [{ kind: "text", text: "[encrypted]" }] },
    },
  ],
};

const summary: Session = { id: "s1", mode: "analyze", title: "Fix the flaky test", model: "example-model", providerId: "vscode", usageDataAvailable: true, turns: [], turnCount: 1, costAiCredits: { known: true, value: 1 } };
const full: Session = {
  ...summary,
  turns: [makeTurn({ index: 0, explanation: "Reads the file before editing." })],
  systemPrompt: [
    { kind: "built-in", label: "Built-in instructions", tokenCount: { known: true, value: 4000, estimated: true } },
    { kind: "repo-instructions", label: "AGENTS.md", tokenCount: { known: true, value: 1000 } },
    { kind: "skill-manifest", label: "Skills", tokenCount: { known: false, reason: "not captured" } },
  ],
  toolInventory: [
    { name: "read_file", loaded: true, invokedInTurns: [0] },
    { name: "run_in_terminal", loaded: true, invokedInTurns: [] },
    { name: "browser_click", loaded: false, invokedInTurns: [] },
  ],
};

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

      expect(await screen.findByRole("heading", { name: "Turn 1 inspector" })).toBeInTheDocument();
      expect(await screen.findByText("Fix the flaky test.")).toBeInTheDocument();
      expect(screen.getByText("2 rounds in this turn")).toBeInTheDocument();
      expect(screen.getByLabelText("Round 0")).toBeChecked();
      expect(screen.getByText("Request · round 0")).toBeInTheDocument();
      expect(screen.getByText("read_file")).toBeInTheDocument();
      expect(screen.getByText("src/foo.ts")).toBeInTheDocument();
      expect(screen.getByText("src/foo.ts · 14.2 KB")).toBeInTheDocument();
      expect(screen.getByText("system: you are an agent")).toBeInTheDocument();
      expect(screen.getByText("7.0 KB")).toBeInTheDocument();
      expect(screen.getByText("Response · round 0")).toBeInTheDocument();
      expect(screen.getByText("I read the file.")).toBeInTheDocument();
      expect(screen.getByText("Let me check the file first.")).toBeInTheDocument();
    });

    it("moves to another round, where withheld reasoning is said to be encrypted and not shown", async () => {
      const { user } = await openInspector();
      await screen.findByText("Request · round 0");

      await user.click(screen.getByLabelText("Round 1"));

      expect(screen.getByText("Request · round 1")).toBeInTheDocument();
      expect(screen.getByText("tool result")).toBeInTheDocument();
      expect(screen.getByText("Done.")).toBeInTheDocument();
      expect(screen.getByText("encrypted")).toBeInTheDocument();
      expect(screen.getByText("withheld by the provider")).toBeInTheDocument();
      expect(screen.queryByText("[encrypted]")).not.toBeInTheDocument();
    });

    it("offers Pretty and Raw, with Pretty chosen", async () => {
      const { user } = await openInspector();
      await screen.findByText("Request · round 0");

      expect(screen.getByLabelText("Pretty")).toBeChecked();
      await user.click(screen.getByLabelText("Raw"));
      expect(screen.getByLabelText("Raw")).toBeChecked();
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

      expect(await screen.findByText("No request or response captured")).toBeInTheDocument();
      expect(screen.getByText("No request/response data captured for this session — enable agentDebugLog.fileLogging.enabled and reload VS Code.")).toBeInTheDocument();
    });
  });

  describe("session tabs", () => {
    it("shows the Tools tab: every tool, whether it was loaded, and in how many turns it was used", async () => {
      const { user } = await openSession();

      await user.click(screen.getByLabelText("Tools"));

      expect(screen.getByText("Tools: loaded vs. used")).toBeInTheDocument();
      expect(screen.getAllByRole("img", { name: /^(Loaded|Not loaded)$/ }).map((dot) => dot.getAttribute("aria-label"))).toEqual(["Loaded", "Loaded", "Not loaded"]);
      expect(screen.getByTitle("Used in 1 turn")).toHaveTextContent("1");
      expect(screen.getAllByTitle("Not invoked")).toHaveLength(2);
      expect(["read_file", "run_in_terminal", "browser_click"].map((name) => screen.getByText(name))).toHaveLength(3);
    });

    it("says that no tool inventory was captured, not that no tools were loaded", async () => {
      const { user } = await openSession({ ...full, toolInventory: [] });

      await user.click(screen.getByLabelText("Tools"));

      expect(screen.getByText("No tool inventory captured for this session.")).toBeInTheDocument();
    });

    it("shows the System prompt tab's breakdown, with an estimate marked and an unknown size as a dash", async () => {
      const { user } = await openSession();

      await user.click(screen.getByLabelText("System prompt"));

      expect(screen.getByText("System prompt breakdown")).toBeInTheDocument();
      expect(screen.getByText("Built-in instructions").nextSibling).toHaveTextContent("~4,000");
      expect(screen.getByText("AGENTS.md").nextSibling).toHaveTextContent("1,000");
      expect(screen.getByText("Skills").nextSibling).toHaveTextContent("—");
    });

    it("says that no prompt artifacts were captured when the breakdown is empty", async () => {
      const { user } = await openSession({ ...full, systemPrompt: [] });

      await user.click(screen.getByLabelText("System prompt"));

      expect(screen.getByText("No prompt artifacts captured for this session — enable agentDebugLog.fileLogging.enabled and reload VS Code.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Open system prompt inspector" })).not.toBeInTheDocument();
    });
  });

  describe("system prompt inspector", () => {
    async function openPromptInspector(extra = {}) {
      const app = await openSession(full, extra);
      await app.user.click(screen.getByLabelText("System prompt"));
      await app.user.click(screen.getByRole("button", { name: "Open system prompt inspector" }));
      return app;
    }

    it("lists the prompt's structure and shows its text in the Pretty format", async () => {
      await openPromptInspector();

      expect(await screen.findByRole("heading", { name: "System prompt inspector" })).toBeInTheDocument();
      expect(await screen.findByText("System prompt loaded.")).toBeInTheDocument();
      expect(screen.getAllByRole("button", { name: /^(Preamble|Security Requirements|Skills|graphify|Name|Description)$/ }).map((button) => button.textContent)).toEqual(["Preamble", "Security Requirements", "Skills", "graphify", "Name", "Description"]);
      expect(screen.getByLabelText("Pretty")).toBeChecked();
      expect(screen.getByLabelText("Raw")).not.toBeChecked();
      expect(screen.getByLabelText("Icicle")).not.toBeChecked();
      expect(screen.getByText("Select a section on the left to see what it does.")).toBeInTheDocument();
    });

    it("describes a section when it is picked, and says whether the description is sourced", async () => {
      const { user } = await openPromptInspector();

      await user.click(await screen.findByRole("button", { name: "Security Requirements" }));

      expect(screen.queryByText("Select a section on the left to see what it does.")).not.toBeInTheDocument();
      const description = screen.getByText("Component description").parentElement!;
      expect(description).toHaveTextContent("Security Requirements");
      expect(description).toHaveTextContent("Vigilance rules layered on top of the core instructions: watch for OWASP Top 10 issues in generated code");
      expect(description).toHaveTextContent("Sourced");
      expect(description).toHaveTextContent("https://github.com/microsoft/vscode-copilot-chat — anthropicPrompts.tsx");
    });

    it("says it could not load the prompt, and why, when none was captured", async () => {
      await openPromptInspector({
        "/api/sessions/s1/system-prompt": () => {
          throw new Error("no prompt");
        },
      });

      expect(await screen.findByText("Couldn't load the system prompt")).toBeInTheDocument();
      expect(screen.getByText("No system prompt captured for this session — enable agentDebugLog.fileLogging.enabled and reload VS Code.")).toBeInTheDocument();
    });
  });
});
