// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { summarizeRoundUsage, type CostFigure, type RoundUsage, type Session, type TurnCostFigures, type TurnInspectorDetail } from "@agent-cost-analyzer/domain";
import type { LogProvider } from "../../../data-sources/log-providers/log-provider.js";
import type { SystemPromptTextLookup } from "../../../data-sources/log-providers/system-prompt-text-reader.js";
import type { TurnPricer } from "../../pricing/turn-cost-figures.js";
import { FakeProvider, sampleSessions } from "../../../test-support/audit-fakes.js";
import { BadRequestError, InternalError, NotFoundError } from "../api-errors.js";
import { SessionsRouter, type ActiveLogProviderSource } from "./sessions-router.js";

// Ledger v2 task 6.1a: the sessions router against fake collaborators only,
// an active-provider source and an optional pricer. No registry, no
// ApiService, no transport.

const detail: TurnInspectorDetail = { turnIndex: 0, userMessage: [], rounds: [] };

// A provider whose turn 0 of every known session has a detail, and which
// captures the given system prompts.
function sessionsProvider(id: string, prompts: Record<string, SystemPromptTextLookup> = {}): LogProvider {
  const provider = new FakeProvider(id, sampleSessions);
  return Object.assign(provider, {
    readTurnDetail: async (sessionId: string, turnIndex: number) =>
      (await provider.readSession(sessionId)) && turnIndex === 0 ? detail : null,
    lookupSystemPromptText: async (sessionId: string): Promise<SystemPromptTextLookup> =>
      prompts[sessionId] ?? { status: "unknown-session" },
  });
}

// Every read fails, as a corrupt store would.
class FailingProvider extends FakeProvider {
  constructor() {
    super("vscode", []);
  }
  override async listSessions(): Promise<Session[]> {
    throw new Error("store is corrupt");
  }
  override async readSession(): Promise<Session | null> {
    throw new Error("store is corrupt");
  }
  override async readTurnDetail(): Promise<TurnInspectorDetail | null> {
    throw new Error("store is corrupt");
  }
  async lookupSystemPromptText(): Promise<SystemPromptTextLookup> {
    throw new Error("store is corrupt");
  }
}

// The source asks for the active provider on every call, so a switch
// between calls is seen.
function sourceOf(...providers: LogProvider[]): ActiveLogProviderSource & { activate(id: string): void } {
  let active = providers[0]!;
  return {
    getActiveProvider: () => active,
    activate: (id) => {
      active = providers.find((provider) => provider.id === id)!;
    },
  };
}

const unknown = (reason: string): CostFigure => ({ known: false, reason });
const pricedFigure: CostFigure = { known: true, amount: 0.25, currency: "USD", basis: "priced" };
const figures: TurnCostFigures = { billed: unknown("none"), reported: unknown("none"), priced: pricedFigure };
const pricer: TurnPricer = { figuresFor: () => figures };
const sessionPricing = { pricer: { snapshot: () => pricer } };

async function rejection(promise: Promise<unknown>): Promise<Error> {
  return promise.then(
    () => {
      throw new Error("expected a rejection");
    },
    (reason: unknown) => reason as Error,
  );
}

describe("SessionsRouter", () => {
  describe("listSessions", () => {
    it("returns the active provider's summaries", async () => {
      const router = new SessionsRouter({ registry: sourceOf(sessionsProvider("vscode")) });

      const sessions = await router.listSessions();

      expect(sessions.map((session) => session.id)).toEqual(["old", "mid", "new"]);
      expect(sessions.every((session) => session.turns.length === 0)).toBe(true);
    });

    it("lets a source failure through unchanged", async () => {
      const error = await rejection(new SessionsRouter({ registry: sourceOf(new FailingProvider()) }).listSessions());

      expect(error).not.toBeInstanceOf(InternalError);
      expect(error.message).toBe("store is corrupt");
    });

    it("reads whichever provider is active at the time of the call", async () => {
      const source = sourceOf(sessionsProvider("vscode"), new FakeProvider("other", [sampleSessions[1]!]));
      const router = new SessionsRouter({ registry: source });

      source.activate("other");

      expect((await router.listSessions()).map((session) => session.id)).toEqual(["mid"]);
    });
  });

  describe("getSession", () => {
    it("returns the full session", async () => {
      const session = await new SessionsRouter({ registry: sourceOf(sessionsProvider("vscode")) }).getSession("mid");

      expect(session).toEqual(sampleSessions[1]);
    });

    it("throws NotFoundError for an unknown id", async () => {
      const error = await rejection(new SessionsRouter({ registry: sourceOf(sessionsProvider("vscode")) }).getSession("nope"));

      expect(error).toBeInstanceOf(NotFoundError);
      expect(error.message).toBe('Unknown session id "nope"');
    });

    it("wraps a source failure in InternalError that keeps the cause", async () => {
      const error = await rejection(new SessionsRouter({ registry: sourceOf(new FailingProvider()) }).getSession("x"));

      expect(error).toBeInstanceOf(InternalError);
      expect(error.message).toBe('Failed to load session "x": store is corrupt');
      expect((error.cause as Error).message).toBe("store is corrupt");
    });

    it("prices a priced provider's session when pricing is given", async () => {
      const router = new SessionsRouter({ registry: sourceOf(sessionsProvider("claude-code")), sessionPricing });

      const session = await router.getSession("old");

      expect(session.turns.map((turn) => turn.usage.pricedCost)).toEqual([pricedFigure]);
    });

    it("leaves a provider with AI Credits unpriced", async () => {
      const router = new SessionsRouter({ registry: sourceOf(sessionsProvider("vscode")), sessionPricing });

      expect(await router.getSession("old")).toEqual(sampleSessions[0]);
    });

    it("leaves every session unpriced without pricing", async () => {
      const router = new SessionsRouter({ registry: sourceOf(sessionsProvider("claude-code")) });

      expect(await router.getSession("old")).toEqual(sampleSessions[0]);
    });
  });

  describe("getTurnDetail", () => {
    const router = new SessionsRouter({ registry: sourceOf(sessionsProvider("vscode")) });

    it.each([[0], ["0"]])("returns the detail for turn index %j", async (turnIndex) => {
      expect(await router.getTurnDetail("old", turnIndex)).toEqual({ ...detail, roundUsageTotals: summarizeRoundUsage([]) });
    });

    // Ledger v2 task 6.3: the payload says how many rounds know each figure.
    it("adds each figure's total over the rounds, with how many rounds know it", async () => {
      const usage = (output: RoundUsage["output"]): RoundUsage => ({
        uncachedInput: { known: true, value: 1 },
        cacheWrite: { known: true, value: 0 },
        cacheRead: { known: true, value: 2 },
        tool: { known: false, reason: "no split" },
        vision: { known: false, reason: "no split" },
        reasoning: { known: true, value: 0 },
        output,
        costAiCredits: { known: false, reason: "no AI Credits" },
        model: "m",
      });
      const round = (index: number, output: RoundUsage["output"]) => ({
        request: { index, addedMessages: [], toolCalls: [] },
        response: { index, response: [] },
        usage: usage(output),
      });
      const withRounds: TurnInspectorDetail = { turnIndex: 0, userMessage: [], rounds: [round(0, { known: true, value: 5 }), round(1, { known: false, reason: "not logged" })] };
      const provider = Object.assign(new FakeProvider("vscode", sampleSessions), { readTurnDetail: async () => withRounds });

      const result = await new SessionsRouter({ registry: sourceOf(provider) }).getTurnDetail("old", 0);

      expect(result.rounds).toEqual(withRounds.rounds);
      expect(result.roundUsageTotals?.output).toEqual({ value: 5, knownRounds: 1, rounds: 2 });
      expect(result.roundUsageTotals?.costAiCredits).toEqual({ value: null, knownRounds: 0, rounds: 2 });
    });

    it("adds no totals when the rounds themselves are unknown", async () => {
      const unknown: TurnInspectorDetail = { turnIndex: 0, userMessage: [], rounds: [], unavailableReason: "the event log is missing" };
      const provider = Object.assign(new FakeProvider("vscode", sampleSessions), { readTurnDetail: async () => unknown });

      expect(await new SessionsRouter({ registry: sourceOf(provider) }).getTurnDetail("old", 0)).toEqual(unknown);
    });

    it.each([["not-a-number"], ["-1"], [-1], [1.5], [""], [undefined], [null], [Number.NaN], [Infinity], [-1e20]])(
      "rejects turn index %j with BadRequestError",
      async (turnIndex) => {
        const error = await rejection(router.getTurnDetail("old", turnIndex));

        expect(error).toBeInstanceOf(BadRequestError);
        expect(error.message).toBe(`"${String(turnIndex)}" is not a valid turn index.`);
      },
    );

    it("throws NotFoundError for an unknown session or turn", async () => {
      const error = await rejection(router.getTurnDetail("old", 3));

      expect(error).toBeInstanceOf(NotFoundError);
      expect(error.message).toBe('Unknown session id "old" or turn index 3');
    });

    it("passes a very large whole index on to the provider, which doesn't know it", async () => {
      const error = await rejection(router.getTurnDetail("old", 1e20));

      expect(error).toBeInstanceOf(NotFoundError);
      expect(error.message).toBe('Unknown session id "old" or turn index 100000000000000000000');
    });

    it("wraps a source failure in InternalError", async () => {
      const error = await rejection(new SessionsRouter({ registry: sourceOf(new FailingProvider()) }).getTurnDetail("x", "2"));

      expect(error).toBeInstanceOf(InternalError);
      expect(error.message).toBe('Failed to load turn 2 for session "x": store is corrupt');
    });
  });

  describe("getSystemPromptText", () => {
    const reader = sessionsProvider("vscode", {
      found: { status: "found", text: "You are helpful." },
      bare: { status: "not-captured" },
    });
    const router = new SessionsRouter({ registry: sourceOf(reader) });

    it("returns the captured text", async () => {
      expect(await router.getSystemPromptText("found")).toBe("You are helpful.");
    });

    it("says nothing was captured for a known session without the artifact", async () => {
      const error = await rejection(router.getSystemPromptText("bare"));

      expect(error).toBeInstanceOf(NotFoundError);
      expect(error.message).toBe('No system-prompt artifact captured for session "bare"');
    });

    it("says the session is unknown for an id the provider doesn't know", async () => {
      const error = await rejection(router.getSystemPromptText("nope"));

      expect(error).toBeInstanceOf(NotFoundError);
      expect(error.message).toBe('Unknown session id "nope"');
    });

    it("treats every session of a provider without the capability as unknown", async () => {
      const error = await rejection(new SessionsRouter({ registry: sourceOf(new FakeProvider("mitmproxy", sampleSessions)) }).getSystemPromptText("old"));

      expect(error).toBeInstanceOf(NotFoundError);
      expect(error.message).toBe('Unknown session id "old"');
    });

    it("wraps a source failure in InternalError", async () => {
      const error = await rejection(new SessionsRouter({ registry: sourceOf(new FailingProvider()) }).getSystemPromptText("x"));

      expect(error).toBeInstanceOf(InternalError);
      expect(error.message).toBe('Failed to load system prompt for session "x": store is corrupt');
    });
  });
});
