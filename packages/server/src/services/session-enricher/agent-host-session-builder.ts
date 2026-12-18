// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type {
  BetweenTurnsSpend,
  CopilotEventLogStatus,
  Session,
  TokenCount,
  Turn,
  TurnInspectorDetail,
  TurnUsage,
} from "@agent-cost-analyzer/domain";
import { knownWorkspace, sumTokenCounts, unavailableTokenCount, unknownWorkspace } from "@agent-cost-analyzer/domain";
import type { SessionWorkspace } from "@agent-cost-analyzer/domain";
import type { AgentHostSessionRow } from "../../data-sources/agent-host/agent-host-catalog.js";
import {
  nanoAiuToAiCredits,
  type AgentHostTurnEventRef,
  type AgentHostTurnRow,
  type AgentHostTurnUsage,
} from "../../data-sources/agent-host/agent-session-store.js";
import type { CopilotEvent } from "../../data-sources/agent-host/copilot-event.js";
import { buildAgentHostSystemPrompt } from "./agent-host-system-prompt-builder.js";
import { indexSubagentStarts } from "./agent-host-tool-call-origin.js";
import {
  buildAgentHostTurnContent,
  buildUnmatchedAgentHostTurnContent,
  indexToolOutcomeEvents,
  type AgentHostTurnContent,
} from "./agent-host-turn-content-builder.js";
import { buildAgentHostTurnInspector } from "./agent-host-turn-inspector-builder.js";
import {
  AGENT_HOST_FIELD_NOT_RECORDED_REASON,
  buildAgentHostTurnTokenDetail,
  type AgentHostTurnTokenDetail,
} from "./agent-host-turn-token-detail-builder.js";
import { segmentCopilotTurns, TURN_EVENT_NOT_FOUND_REASON, type SegmentedTurn } from "./copilot-turn-segmenter.js";
import { buildAnalyzeExplanation, fallbackSessionTitle, UNKNOWN_MODEL } from "./session-enricher.js";

// Maps VS Code Agent Host sessions (vscode-extension.md steps 10.13 and
// 10.14) to the domain shapes, the counterpart of session-enricher.ts for
// classic Copilot Chat sessions: tokens and AI Credits from session.db, turn
// text, tool calls and the system prompt from the Copilot CLI event log.
// Pure: the readers in data-sources/agent-host/ do the I/O.

// Tool and vision only: cache write and reasoning come from the event log.
// Kept beside the usage records' rules, which the inspector's rounds share.
export { AGENT_HOST_FIELD_NOT_RECORDED_REASON };
export const AGENT_HOST_TURN_TOKENS_UNAVAILABLE_REASON =
  "VS Code's Agent Host recorded no token totals for this turn.";
export const AGENT_HOST_TURN_COST_UNAVAILABLE_REASON =
  "VS Code's Agent Host recorded no AI Credits for this turn.";
export const AGENT_HOST_SESSION_COST_UNAVAILABLE_REASON =
  "VS Code's Agent Host recorded no AI Credits for at least one turn of this session, so its total is unknown.";
// The session's running total exceeds the sum of its turns (owner's
// decisions, 2026-12-16): the difference is billed, but in no turn.
export const AGENT_HOST_BETWEEN_TURNS_REASON =
  "Background subagent runs kept working between turns; the session's running total counts their AI Credits, but no turn does.";
// Phase 15 step 15.1: neither the catalog payload nor the event log names a
// local folder (a remote window, or the log wasn't read or has no start).
export const AGENT_HOST_NO_FOLDER_REASON =
  "VS Code's Agent Host records no local working folder for this session.";
export const AGENT_HOST_NO_TURNS_REASON = "VS Code's Agent Host has recorded no turns for this session.";
export const AGENT_HOST_SESSION_DB_MISSING_REASON =
  "This session's Agent Host database (agentSessionData/<session>/session.db) is missing or unreadable, so its turns and usage are unknown.";
// Only when the event log wasn't opened (a list summary's turns); a read,
// missing or unreadable log explains itself.
export const AGENT_HOST_USAGE_RECORDS_NOT_READ_REASON =
  "This Agent Host session's Copilot CLI event log wasn't read, so this turn's cache-write and reasoning tokens are unknown.";
export const AGENT_HOST_TURN_TEXT_UNAVAILABLE_NOTE =
  "This Agent Host session's Copilot CLI event log wasn't read, so this turn shows only its tokens and AI Credits.";

// What one session.db holds, already read; null when the file is missing.
export interface AgentHostSessionStoreContents {
  turns: AgentHostTurnRow[];
  model: string | null;
  title: string | null;
}

// Every event type the builders above read. The source parses only these,
// which drops the bulk of a log (permission.requested lines reach 500 KB,
// hook.*, model.*), so cached logs stay small. A
// builder that starts reading another type must add it here.
const EVENT_TYPES_USED = new Set([
  "user.message",
  "assistant.turn_start",
  "assistant.message",
  "tool.execution_start",
  "tool.execution_complete",
  "permission.completed",
  // Step 10.20: agentName labels a subagent run's tool calls.
  "subagent.started",
  "abort",
  "system.message",
  "session.shutdown",
  "session.compaction_start",
  "session.binary_asset",
  "session.usage_record",
  // Phase 15 step 15.1: its data.context.cwd is the session's folder.
  "session.start",
]);

export function isAgentHostEventTypeUsed(type: string): boolean {
  return EVENT_TYPES_USED.has(type);
}

// The session's Copilot CLI event log as the source found it. A read log
// comes with session.db's turn join keys (rowid order), so the builder can
// cut it into turns; the other states carry the reason shown to the user.
export type AgentHostEventLog =
  | { status: "read"; events: CopilotEvent[]; turnRefs: AgentHostTurnEventRef[] }
  | { status: "missing" | "unreadable"; reason: string };

export interface AgentHostSessionInput {
  catalogRow: AgentHostSessionRow;
  store: AgentHostSessionStoreContents | null;
  // Omitted when the log wasn't opened: the list never opens it.
  eventLog?: AgentHostEventLog;
}

function known(value: number): TokenCount {
  return { known: true, value };
}

// detail comes from the event log's usage records; without it (the log wasn't
// read) cache write and reasoning are unknown.
export function buildAgentHostTurnUsage(usage: AgentHostTurnUsage | null, detail?: AgentHostTurnTokenDetail): TurnUsage {
  const notRecorded = unavailableTokenCount(AGENT_HOST_FIELD_NOT_RECORDED_REASON);
  const notRead = unavailableTokenCount(AGENT_HOST_USAGE_RECORDS_NOT_READ_REASON);
  const cacheWrite = detail?.cacheWrite ?? notRead;
  const noTokens = unavailableTokenCount(AGENT_HOST_TURN_TOKENS_UNAVAILABLE_REASON);
  const tokens = usage?.tokens ?? null;
  const nanoAiu = usage?.nanoAiu ?? null;
  return {
    // The Agent Host's input count includes the cache hits and, when known,
    // the cache writes, so the three input parts still sum to it.
    uncachedInput: tokens ? known(Math.max(tokens.input - tokens.cached - (cacheWrite.known ? cacheWrite.value : 0), 0)) : noTokens,
    cacheWrite,
    cacheRead: tokens ? known(tokens.cached) : noTokens,
    tool: notRecorded,
    vision: notRecorded,
    reasoning: detail?.reasoning ?? notRead,
    output: tokens ? known(tokens.output) : noTokens,
    costAiCredits:
      nanoAiu === null ? unavailableTokenCount(AGENT_HOST_TURN_COST_UNAVAILABLE_REASON) : known(nanoAiuToAiCredits(nanoAiu)),
    model: usage?.model ?? UNKNOWN_MODEL,
  };
}

// How each turn's text and tool calls were found: from the log, unknown for
// a stated reason, or not looked up at all.
type TurnContentSource =
  // turn is the segmentation the content came from, reused for the token detail.
  | { kind: "content"; content: AgentHostTurnContent; turn: SegmentedTurn }
  // note explains the missing text; usageReason, the missing usage records.
  | { kind: "unavailable"; note: string; usageReason: string };

function unknownTokenDetail(reason: string): AgentHostTurnTokenDetail {
  return { cacheWrite: unavailableTokenCount(reason), reasoning: unavailableTokenCount(reason) };
}

function turnTokenDetail(row: AgentHostTurnRow, source: TurnContentSource): AgentHostTurnTokenDetail {
  if (source.kind === "unavailable") {
    return unknownTokenDetail(source.usageReason);
  }
  if (!source.turn.matched) {
    return unknownTokenDetail(source.turn.reason);
  }
  return buildAgentHostTurnTokenDetail(source.turn.events, row.usage?.tokens ?? null);
}

function buildExplanation(row: AgentHostTurnRow, usage: TurnUsage, note: string | undefined): string {
  const tokens = row.usage?.tokens ? buildAnalyzeExplanation(usage) : AGENT_HOST_TURN_TOKENS_UNAVAILABLE_REASON;
  return note ? `${tokens} ${note}` : tokens;
}

function buildTurn(row: AgentHostTurnRow, index: number, source: TurnContentSource): Turn {
  const usage = buildAgentHostTurnUsage(row.usage, turnTokenDetail(row, source));
  if (source.kind === "unavailable") {
    return { index, userMessage: "", assistantResponse: "", toolCalls: [], usage, explanation: buildExplanation(row, usage, source.note) };
  }
  const { content } = source;
  const startedAt = source.turn.matched ? source.turn.userMessage.timestamp : null;
  return {
    index,
    ...(startedAt ? { startedAt } : {}),
    userMessage: content.userMessage,
    assistantResponse: content.assistantResponse,
    toolCalls: content.toolCalls,
    ...(content.subagentRunGaps ? { subagentRunGaps: content.subagentRunGaps } : {}),
    usage,
    explanation: buildExplanation(row, usage, content.textUnavailableReason),
    ...(content.textUnavailableReason ? { textUnavailableReason: content.textUnavailableReason } : {}),
    ...(content.toolCallsUnavailableReason ? { toolCallsUnavailableReason: content.toolCallsUnavailableReason } : {}),
  };
}

// The log cut into session.db's turns, keyed by turn id so the usage rows
// and the join keys pair up whatever their order.
function segmentedTurnsById(log: Extract<AgentHostEventLog, { status: "read" }>): Map<string, SegmentedTurn> {
  const { turns } = segmentCopilotTurns(log.events, log.turnRefs);
  return new Map(turns.map((turn) => [turn.turnId, turn]));
}

function turnContentSources(rows: AgentHostTurnRow[], eventLog: AgentHostEventLog | undefined): TurnContentSource[] {
  if (eventLog === undefined) {
    return rows.map(() => ({
      kind: "unavailable",
      note: AGENT_HOST_TURN_TEXT_UNAVAILABLE_NOTE,
      usageReason: AGENT_HOST_USAGE_RECORDS_NOT_READ_REASON,
    }));
  }
  if (eventLog.status !== "read") {
    return rows.map(() => ({ kind: "unavailable", note: eventLog.reason, usageReason: eventLog.reason }));
  }
  const segmented = segmentedTurnsById(eventLog);
  // Over the whole log: a steering message splits a turn, so a call can
  // complete in the next turn's events.
  const outcomes = indexToolOutcomeEvents(eventLog.events);
  const subagentNames = indexSubagentStarts(eventLog.events);
  return rows.map((row) => {
    const turn = segmented.get(row.turnId) ?? { turnId: row.turnId, matched: false, reason: TURN_EVENT_NOT_FOUND_REASON };
    const content = turn.matched ? buildAgentHostTurnContent(turn, { outcomes, subagentNames }) : buildUnmatchedAgentHostTurnContent(turn);
    return { kind: "content", content, turn };
  });
}

function eventLogStatus(eventLog: AgentHostEventLog): CopilotEventLogStatus {
  return eventLog.status === "read" ? { status: "read" } : { status: eventLog.status, reason: eventLog.reason };
}

function hasUsageRecord(row: AgentHostTurnRow): boolean {
  return row.usage !== null && (row.usage.tokens !== null || row.usage.nanoAiu !== null);
}

function lastTurnModel(rows: AgentHostTurnRow[]): string | null {
  for (let i = rows.length - 1; i >= 0; i--) {
    const model = rows[i].usage?.model;
    if (model) {
      return model;
    }
  }
  return null;
}

// The Copilot CLI's session.start records data.context.cwd (the only
// context field in the captured logs).
function sessionStartCwd(eventLog: AgentHostEventLog | undefined): string | null {
  if (eventLog?.status !== "read") {
    return null;
  }
  const start = eventLog.events.find((event) => event.type === "session.start");
  const context = start?.data.context;
  if (typeof context !== "object" || context === null) {
    return null;
  }
  const cwd = (context as Record<string, unknown>).cwd;
  return typeof cwd === "string" ? cwd : null;
}

// The catalog's folder is there for list summaries too; the log's is the fallback.
function agentHostWorkspace(catalogRow: AgentHostSessionRow, eventLog: AgentHostEventLog | undefined): SessionWorkspace {
  return (
    knownWorkspace(catalogRow.workingFolder) ??
    knownWorkspace(sessionStartCwd(eventLog)) ??
    unknownWorkspace(AGENT_HOST_NO_FOLDER_REASON)
  );
}

// An invalid Date throws from toISOString, and a session without a start is
// still listable (startedAt is optional in the domain).
function isoStart(startedAtMs: number): string | undefined {
  return Number.isFinite(startedAtMs) ? new Date(startedAtMs).toISOString() : undefined;
}

interface SessionBill {
  cost: TokenCount;
  betweenTurnsSpend?: BetweenTurnsSpend;
}

// The last turn, in rowid order, whose running total is valid (the reader
// turns a malformed one into null). Not the largest: the store's own
// closing figure is the last one it wrote.
// The last turn in rowid order with a valid running total (the reader
// reads a malformed one as null), as its index and value.
function lastRunningNanoAiu(rows: readonly AgentHostTurnRow[]): { index: number; running: number } | null {
  for (let i = rows.length - 1; i >= 0; i--) {
    const running = rows[i]!.usage?.sessionNanoAiu ?? null;
    if (running !== null) {
      return { index: i, running };
    }
  }
  return null;
}

const ownNanoAiu = (rows: readonly AgentHostTurnRow[]): number => rows.reduce((total, row) => total + (row.usage?.nanoAiu ?? 0), 0);

// The running total R of the last turn k that records one, minus the turns
// up to and including k, in nanoAiu, when positive: background subagent
// runs that kept working between turns are in R and in no turn. A running
// total at or below those turns only lags, so they stand. The turns after
// k add their own figures to the bill.
function betweenTurnsNanoAiu(rows: readonly AgentHostTurnRow[]): { bill: number; between: number } | null {
  const last = lastRunningNanoAiu(rows);
  if (last === null) {
    return null;
  }
  const between = last.running - ownNanoAiu(rows.slice(0, last.index + 1));
  return between > 0 ? { bill: ownNanoAiu(rows) + between, between } : null;
}

// All-or-nothing like the classic path (constraint 6), and unknown rather
// than 0 when there's nothing to sum, as computeSessionCost does; an unknown
// turn leaves no amount between turns either.
function sessionBill(store: AgentHostSessionStoreContents | null, turns: Turn[]): SessionBill {
  if (store === null) {
    return { cost: unavailableTokenCount(AGENT_HOST_SESSION_DB_MISSING_REASON) };
  }
  if (turns.length === 0) {
    return { cost: unavailableTokenCount(AGENT_HOST_NO_TURNS_REASON) };
  }
  const sum = sumTokenCounts(
    turns.map((built) => built.usage.costAiCredits),
    AGENT_HOST_SESSION_COST_UNAVAILABLE_REASON,
  );
  const gap = sum.known ? betweenTurnsNanoAiu(store.turns) : null;
  if (gap === null) {
    return { cost: sum };
  }
  const sessionTotalAiCredits = nanoAiuToAiCredits(gap.bill);
  return {
    cost: known(sessionTotalAiCredits),
    betweenTurnsSpend: { aiCredits: nanoAiuToAiCredits(gap.between), sessionTotalAiCredits, reason: AGENT_HOST_BETWEEN_TURNS_REASON },
  };
}

// No providerId: the provider that lists the session stamps its own.
export function buildAgentHostSession({ catalogRow, store, eventLog }: AgentHostSessionInput): Session {
  const rows = store?.turns ?? [];
  const sources = turnContentSources(rows, eventLog);
  const turns = rows.map((row, index) => buildTurn(row, index, sources[index]!));
  const startedAt = isoStart(catalogRow.startedAtMs);
  // The Tools tab stays unset: the log records no tool definitions (owner, 2026-10-29).
  const systemPrompt = eventLog?.status === "read" ? buildAgentHostSystemPrompt(eventLog.events)?.components : undefined;
  const bill = sessionBill(store, turns);
  return {
    id: catalogRow.id,
    mode: "analyze",
    title: store?.title ?? catalogRow.title ?? fallbackSessionTitle(catalogRow.id),
    model: store?.model ?? lastTurnModel(rows) ?? UNKNOWN_MODEL,
    turns,
    turnCount: turns.length,
    costAiCredits: bill.cost,
    ...(bill.betweenTurnsSpend ? { betweenTurnsSpend: bill.betweenTurnsSpend } : {}),
    usageDataAvailable: rows.some(hasUsageRecord),
    copilotHarness: "agent-host",
    ...(eventLog ? { copilotEventLog: eventLogStatus(eventLog) } : {}),
    ...(systemPrompt ? { systemPrompt } : {}),
    ...(startedAt ? { startedAt } : {}),
    workspace: agentHostWorkspace(catalogRow, eventLog),
  };
}

// The list's summary (turns: [], the GET /api/sessions contract). The turns
// are read anyway for the session's AI Credits, so the rest is exact.
export function buildAgentHostSessionSummary(input: AgentHostSessionInput): Session {
  return { ...buildAgentHostSession(input), turns: [] };
}

// One turn's inspector rounds, by its session.db index (the caller checks
// the index exists). Unknown rounds are never an empty list that reads as
// "no requests" (constraint 6): they carry the reason instead.
// `rows` are session.db's turns: their totals decide whether the event log's
// usage records, and so the rounds' usage, can be trusted (task 6.3).
export function buildAgentHostTurnDetail(turnIndex: number, eventLog: AgentHostEventLog, rows: readonly AgentHostTurnRow[] = []): TurnInspectorDetail {
  const unavailable = (reason: string): TurnInspectorDetail => ({ turnIndex, userMessage: [], rounds: [], unavailableReason: reason });
  if (eventLog.status !== "read") {
    return unavailable(eventLog.reason);
  }
  const turn = segmentCopilotTurns(eventLog.events, eventLog.turnRefs).turns[turnIndex];
  if (!turn) {
    return unavailable(TURN_EVENT_NOT_FOUND_REASON);
  }
  if (!turn.matched) {
    return unavailable(turn.reason);
  }
  const totals = rows.find((row) => row.turnId === turn.turnId)?.usage?.tokens ?? null;
  return buildAgentHostTurnInspector(turnIndex, turn, totals);
}
