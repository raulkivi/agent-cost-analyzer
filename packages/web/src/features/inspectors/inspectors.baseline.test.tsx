// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 3: the inspectors baseline run against the feature folder
// alone, over an in-memory transport and route (no App, no fetch). The
// expectations are the phase 0 baseline's own.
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
} from "../../test-support/inspectors-expectations.js";
import { renderFeature } from "../../test-support/feature-harness.js";
import type { InMemoryAnswers } from "../../api-client/in-memory-transport.js";
import { Inspectors } from "./index.js";

const TURN_INSPECTOR = "#/analyze/session/s1/inspect";
const PROMPT_INSPECTOR = "#/analyze/session/s1/prompt";

function mountInspector(hash: string, answers: InMemoryAnswers = {}, onOpenPromptInEditor?: (text: string) => void) {
  return renderFeature((open) => <Inspectors session={open.session} onOpenPromptInEditor={onOpenPromptInEditor} />, {
    hash,
    answers: { getSession: full, getTurnDetail: detail, getSystemPromptText: PROMPT_TEXT, ...answers },
  });
}

describe("feature baseline: inspectors, alone over an in-memory transport and route", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal("fetch", () => Promise.reject(new Error("A feature test must not reach fetch")));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("turn inspector", () => {
    it("shows the user message, the rounds, and round 0's request and response", async () => {
      const { transport } = mountInspector(TURN_INSPECTOR);

      await expectTurnInspectorRoundZero();

      expect(transport.calls).toEqual([
        { method: "getSession", params: { id: "s1" } },
        { method: "getTurnDetail", params: { sessionId: "s1", turnIndex: 0 } },
      ]);
    });

    it("moves to another round, where withheld reasoning is said to be encrypted and not shown", async () => {
      const { user } = mountInspector(TURN_INSPECTOR);

      await expectOtherRoundWithEncryptedReasoning(user);
    });

    it("offers Pretty and Raw, with Pretty chosen", async () => {
      const { user } = mountInspector(TURN_INSPECTOR);

      await expectPrettyAndRawFormats(user);
    });

    it("says that nothing was captured when the session logged no usage data, without asking for the turn", async () => {
      const noUsage: Session = { ...full, usageDataAvailable: false };
      const { transport } = mountInspector(TURN_INSPECTOR, { getSession: noUsage });

      await expectNothingCaptured();

      expect(transport.calls.map((call) => call.method)).toEqual(["getSession"]);
    });

    it("closes with Back, one step back to the session", async () => {
      const { user, source } = mountInspector(TURN_INSPECTOR);
      await screen.findByText("Request · round 0");

      await user.click(screen.getByRole("button", { name: "← Back to session" }));
      expect(screen.queryByRole("heading", { name: "Turn 1 inspector" })).not.toBeInTheDocument();
      expect(source.current()).toBe("#/analyze/session/s1");
    });

    it("closes with Escape too", async () => {
      const { user, source } = mountInspector(TURN_INSPECTOR);
      await screen.findByText("Request · round 0");

      await user.keyboard("{Escape}");

      expect(screen.queryByRole("heading", { name: "Turn 1 inspector" })).not.toBeInTheDocument();
      expect(source.current()).toBe("#/analyze/session/s1");
    });

    it("inspects the turn the route names", async () => {
      const { transport } = mountInspector("#/analyze/session/s1/turn/1/inspect", {
        getSession: { ...full, turns: [...full.turns, { ...full.turns[0]!, index: 1 }] },
      });

      expect(await screen.findByRole("heading", { name: "Turn 2 inspector" })).toBeInTheDocument();
      expect(transport.calls.at(-1)).toEqual({ method: "getTurnDetail", params: { sessionId: "s1", turnIndex: 1 } });
    });
  });

  describe("system prompt inspector", () => {
    it("lists the prompt's structure and shows its text in the Readable format", async () => {
      const { transport } = mountInspector(PROMPT_INSPECTOR);

      await expectPromptStructureInReadableFormat();

      expect(transport.calls).toEqual([
        { method: "getSession", params: { id: "s1" } },
        { method: "getSystemPromptText", params: { id: "s1" } },
      ]);
    });

    it("describes a section when it is picked, and says whether the description is sourced", async () => {
      const { user } = mountInspector(PROMPT_INSPECTOR);

      await expectSectionDescribedWhenPicked(user);
    });

    it("says it could not load the prompt, and why, when none was captured", async () => {
      mountInspector(PROMPT_INSPECTOR, {
        getSystemPromptText: () => {
          throw new Error("no prompt");
        },
      });

      await expectPromptLoadFailure();
    });

    it("hands the prompt text to the shell's open-in-editor callback, when it offers one", async () => {
      const onOpenPromptInEditor = vi.fn();
      const { user } = mountInspector(PROMPT_INSPECTOR, {}, onOpenPromptInEditor);
      await screen.findByText("System prompt loaded.");

      await user.click(screen.getByRole("button", { name: "Open prompt in editor" }));

      expect(onOpenPromptInEditor).toHaveBeenCalledWith(PROMPT_TEXT);
    });
  });

  it("shows nothing when the route names no inspector", async () => {
    const { container, transport } = mountInspector("#/analyze/session/s1");

    await vi.waitFor(() => expect(transport.calls).toHaveLength(1));
    expect(container).toBeEmptyDOMElement();
  });
});
