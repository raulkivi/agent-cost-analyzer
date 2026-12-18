// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { PromptChangeMarker, RequestTrace, Session, TurnInspectorDetail } from "@agent-cost-analyzer/domain";

// The provider-neutral boundary (architecture-reference.md §6.2.1/§12): every log
// source — VS Code local logs, mitmproxy captures, or a future source —
// implements this and nothing else crosses into services/session-enricher,
// the API, or the frontend. A provider returns full, already-normalized
// `Session` values directly (mode: "analyze", providerId set to its own
// id) rather than a separate intermediate shape: since `Session` is already
// the one normalized contract the API/UI consume (domain §5), adding a
// second "normalized record" shape between a provider and that contract
// would be an extra translation step with nothing to translate for — the
// provider *is* the translation from source-specific data into `Session`.
export interface LogProviderAvailability {
  available: boolean;
  unavailableReason?: string;
}

export interface LogProvider {
  readonly id: string;
  readonly label: string;
  // Reflects whether this provider's configured local source can currently
  // be read — never throws; a missing/misconfigured source is a normal,
  // expected state (constraint 6), not an error.
  checkAvailability(): Promise<LogProviderAvailability>;
  // Session summaries (turns: [] per the existing GET /api/sessions
  // contract) for every session this provider can currently see.
  listSessions(): Promise<Session[]>;
  // The full Session for one id, or null if this provider has no session
  // with that id (the API layer turns that into a 404). A source-level
  // failure (e.g. a corrupted store) should reject/throw so the API layer's
  // existing 500 handling applies — only "not found" is a null return.
  readSession(sessionId: string): Promise<Session | null>;
  // One turn's actual LLM request/response round-trip(s) (turn-inspector-
  // plan.md §5.3), fetched on demand rather than up front. `null` has
  // exactly one meaning, matching readSession's null-for-404 convention:
  // the session or the turn index doesn't exist. It does NOT mean "no
  // round-trip data available" — that's a valid, non-null
  // TurnInspectorDetail with `rounds: []`.
  readTurnDetail(sessionId: string, turnIndex: number): Promise<TurnInspectorDetail | null>;
}

// Phase 14 step 14.2 (docs/plans/analyze-session-replay.md §8): the per-
// request trace a replay reads. A separate, optional capability (ISP):
// only providers whose logs record each LLM request implement it (Claude
// Code and Copilot first, D1); the others never have to stub it.
export interface RequestTraceReader {
  // The session's main chain as one record per request, numbers only, in
  // the session's own turns, or null if this provider has no session with
  // that id (as readSession). Turns with no usable request are listed in
  // `notTraced` with their reason, never dropped or zeroed.
  readRequestTrace(sessionId: string): Promise<RequestTrace | null>;
}

export function canReadRequestTrace(provider: LogProvider): provider is LogProvider & RequestTraceReader {
  return typeof (provider as Partial<RequestTraceReader>).readRequestTrace === "function";
}

// Phase 16 SR6 (docs/plans/savings-report.md §4 O2–O4, §15): the trace the
// cache-break classifier reads. For a provider whose log has several agents
// (VS Code: debugName; Claude Code: querySource) it is the chain the cache
// follows, and `promptChanges` says what changed in each request's prompt
// since the same agent's previous one, from hashes and flags only (never
// prompt text). Empty where the log records no such signal. A separate
// optional capability (ISP), as RequestTraceReader.
export interface CacheBreakTrace {
  trace: RequestTrace;
  // By trace request index; a request with no entry has no recorded signal.
  promptChanges: ReadonlyMap<number, PromptChangeMarker>;
}

export interface CacheBreakTraceReader {
  readCacheBreakTrace(sessionId: string): Promise<CacheBreakTrace | null>;
}

export function canReadCacheBreakTrace(provider: LogProvider): provider is LogProvider & CacheBreakTraceReader {
  return typeof (provider as Partial<CacheBreakTraceReader>).readCacheBreakTrace === "function";
}

// Session cache §13: a session for cost answers only (cost-session.ts): the
// cost fields equal the full read's, the tool-call audit and text are left
// out. A separate optional capability (ISP): a provider whose full read costs
// no more than this one never implements it, and readCostSessionFrom falls
// back to its full read.
export interface CostSessionReader {
  // Null exactly when readSession would be null.
  readCostSession(sessionId: string): Promise<Session | null>;
}

export function canReadCostSession(provider: LogProvider): provider is LogProvider & CostSessionReader {
  return typeof (provider as Partial<CostSessionReader>).readCostSession === "function";
}

/** The provider's cost read, else its full read: either answers every cost question alike. */
export function readCostSessionFrom(provider: LogProvider, sessionId: string): Promise<Session | null> {
  return canReadCostSession(provider) ? provider.readCostSession(sessionId) : provider.readSession(sessionId);
}
