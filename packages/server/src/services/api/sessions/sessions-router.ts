// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { summarizeRoundUsage, type Session, type TurnInspectorDetail } from "@agent-cost-analyzer/domain";
import type { LogProvider } from "../../../data-sources/log-providers/log-provider.js";
import {
  supportsSystemPromptText,
  type SystemPromptTextLookup,
} from "../../../data-sources/log-providers/system-prompt-text-reader.js";
import type { SessionCostSources } from "../../analysis/analysis-query-service.js";
import { withPricedCosts } from "../../cost/priced-subagent-usage.js";
import { BadRequestError, NotFoundError } from "../api-errors.js";
import { loadFailure } from "../api-failures.js";

// The one registry method this feature needs (ISP): sessions are always read
// from the provider that is active at the time of the call.
export interface ActiveLogProviderSource {
  getActiveProvider(): LogProvider;
}

export interface SessionsRouterDeps {
  registry: ActiveLogProviderSource;
  // Step CS13: prices a Claude Code session's usage (no AI Credits) for the UI.
  sessionPricing?: SessionCostSources;
}

// The sessions feature (Ledger v2 task 6.1a): the active provider's session
// list, one session, one turn's detail and the captured system prompt. Behind
// GET /api/sessions, /api/sessions/:id, /api/sessions/:id/turns/:turnIndex and
// /api/sessions/:id/system-prompt, and the webview RPC methods of the same
// names. It never branches on which provider is active (Phase 9 exit
// criterion): optional per-provider features are asked for as capabilities
// (SystemPromptTextReader).
export class SessionsRouter {
  constructor(private readonly deps: SessionsRouterDeps) {}

  // Session summaries (turns: []). A source failure propagates as-is.
  async listSessions(): Promise<Session[]> {
    return this.deps.registry.getActiveProvider().listSessions();
  }

  async getSession(sessionId: string): Promise<Session> {
    let session: Session | null;
    const provider = this.deps.registry.getActiveProvider();
    try {
      session = await provider.readSession(sessionId);
    } catch (error) {
      throw loadFailure(`session "${sessionId}"`, error);
    }
    if (!session) {
      throw new NotFoundError(`Unknown session id "${sessionId}"`);
    }
    return this.deps.sessionPricing ? withPricedCosts(session, provider.id, this.deps.sessionPricing) : session;
  }

  // One turn's LLM request/response round-trip(s) (turn-inspector-plan.md
  // §5.6), fetched on demand since this content can be arbitrarily large.
  async getTurnDetail(sessionId: string, turnIndex: unknown): Promise<TurnInspectorDetail> {
    const index = parseTurnIndex(turnIndex);
    let detail: TurnInspectorDetail | null;
    try {
      detail = await this.deps.registry.getActiveProvider().readTurnDetail(sessionId, index);
    } catch (error) {
      throw loadFailure(`turn ${index} for session "${sessionId}"`, error);
    }
    if (!detail) {
      throw new NotFoundError(`Unknown session id "${sessionId}" or turn index ${index}`);
    }
    return withRoundUsageTotals(detail);
  }

  // Raw, uninterpreted text of the base system prompt captured for this
  // session — the "inspect as text file" counterpart to the estimated
  // token count in SystemPromptBreakdown. Only providers with the
  // SystemPromptTextReader capability have such an artifact (VS Code's
  // main.jsonl system_prompt file, pi-agent's in-file system messages or
  // sidecar log); for any other provider — mitmproxy, and claude-code,
  // which never writes its base prompt to disk (architecture-reference.md §6.2.6) —
  // every session is unknown for this view.
  async getSystemPromptText(sessionId: string): Promise<string> {
    const provider = this.deps.registry.getActiveProvider();
    if (!supportsSystemPromptText(provider)) {
      throw new NotFoundError(`Unknown session id "${sessionId}"`);
    }
    let lookup: SystemPromptTextLookup;
    try {
      lookup = await provider.lookupSystemPromptText(sessionId);
    } catch (error) {
      throw loadFailure(`system prompt for session "${sessionId}"`, error);
    }
    switch (lookup.status) {
      case "found":
        return lookup.text;
      case "not-captured":
        throw new NotFoundError(`No system-prompt artifact captured for session "${sessionId}"`);
      case "unknown-session":
        throw new NotFoundError(`Unknown session id "${sessionId}"`);
    }
  }
}

// Ledger v2 task 6.3: each figure over the rounds, with how many rounds know
// it, the same for every provider. Rounds that are unknown as a whole
// (unavailableReason) get none, so no total reads as "no rounds".
function withRoundUsageTotals(detail: TurnInspectorDetail): TurnInspectorDetail {
  if (detail.unavailableReason !== undefined) {
    return detail;
  }
  return { ...detail, roundUsageTotals: summarizeRoundUsage(detail.rounds.map((round) => round.usage)) };
}

// Turn indexes arrive as a path segment over HTTP and as a number over the
// webview RPC; both must be a non-negative integer.
function parseTurnIndex(raw: unknown): number {
  const turnIndex = typeof raw === "number" ? raw : typeof raw === "string" && raw !== "" ? Number(raw) : Number.NaN;
  if (!Number.isInteger(turnIndex) || turnIndex < 0) {
    throw new BadRequestError(`"${String(raw)}" is not a valid turn index.`);
  }
  return turnIndex;
}
