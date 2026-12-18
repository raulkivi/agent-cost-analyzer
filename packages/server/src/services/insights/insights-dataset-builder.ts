// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type {
  CostLine,
  InsightSessionRow,
  InsightToolCallRow,
  InsightTurnRow,
  Session,
  TokenCount,
  ToolCallRecord,
  Turn,
  TurnCostFigures,
} from "@agent-cost-analyzer/domain";
import { BETWEEN_TURNS_MODEL_ID, CHANNEL, costBasisTotals, MAX_EVIDENCE_EXCERPT_LENGTH, unknownCost } from "@agent-cost-analyzer/domain";
import { TurnCostFigureBuilder, type TurnPricer } from "../pricing/turn-cost-figures.js";
import { turnLinesOf } from "../pricing/turn-cost-lines.js";
import type { Attribution, AttributionSnapshot } from "../cost-attribution/session-attributor.js";
import { excerptOf } from "../tool-audit/output-redactor.js";
import { toolCallsUnavailableReason, turnToolCallsUnavailableReason } from "../tool-audit/tool-calls-availability.js";
import { statusOf } from "../tool-audit/outcome-tally.js";
import { resolveToolKind } from "../tool-audit/tool-kind-resolver.js";
import { latestTurnStart } from "../cost/session-activity.js";

// Phase 9.11 (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/insights-dashboard.md §3/§4): pure flattening of
// normalized Sessions from every provider into the dashboard's star schema.

export interface ProviderSessions {
  providerId: string;
  providerLabel: string;
  sessions: Session[];
}

export interface InsightRows {
  sessions: InsightSessionRow[];
  turns: InsightTurnRow[];
  toolCalls: InsightToolCallRow[];
}

// Phase 15 step 15.4: who each row's cost belongs to (SessionAttributor,
// DIP: any implementation of this port). A turn is attributed by its own
// folder and model, so a session that moved between repositories splits.
export type RowAttributor = Pick<AttributionSnapshot, "session" | "turn">;

const NOT_CONFIGURED_REASON = "Attribution is not configured for this dataset.";

// The attributor for callers that only need the figures (session cost) or
// predate attribution: every value is unknown, with the reason.
export const NOT_ATTRIBUTED: Attribution = {
  repository: { attributed: false, reason: NOT_CONFIGURED_REASON },
  projectId: null,
  vendor: { known: false, reason: NOT_CONFIGURED_REASON },
  channel: { known: false, reason: NOT_CONFIGURED_REASON },
};

const UNCONFIGURED: RowAttributor = { session: () => NOT_ATTRIBUTED, turn: () => NOT_ATTRIBUTED };

// Step 15.6: without a price book, billed and reported still come from the
// log and priced is unknown with the reason.
const UNPRICED: TurnPricer = new TurnCostFigureBuilder();

type AttributionRowFields = Pick<
  InsightTurnRow,
  "repositoryKey" | "unattributedReason" | "projectId" | "vendorId" | "vendorUnknownReason" | "channel" | "channelUnknownReason"
>;

export function attributionRowFields(attribution: Attribution): AttributionRowFields {
  const { repository, vendor, channel } = attribution;
  return {
    repositoryKey: repository.attributed ? repository.repository.key : null,
    ...(repository.attributed ? {} : { unattributedReason: repository.reason }),
    projectId: repository.attributed ? attribution.projectId : null,
    vendorId: vendor.known ? vendor.vendorId : null,
    ...(vendor.known ? {} : { vendorUnknownReason: vendor.reason }),
    channel: channel.known ? channel.channel : null,
    ...(channel.known ? {} : { channelUnknownReason: channel.reason }),
  };
}

// The between-turns row (owner's decisions, 2026-12-16): no turn and no
// model produced its AI Credits as far as the store records.
export const BETWEEN_TURNS_VENDOR_UNKNOWN_REASON =
  "AI Credits spent between turns belong to no turn, so their model and vendor are unknown.";
export const BETWEEN_TURNS_REPORTED_UNKNOWN_REASON =
  "The log reports no cost of its own for AI Credits spent between turns; only the billed figure is known.";
export const BETWEEN_TURNS_PRICED_UNKNOWN_REASON =
  "AI Credits spent between turns have no tokens or model to price, so only the billed figure is known.";

export function sessionKeyOf(providerId: string, sessionId: string): string {
  return `${providerId}:${sessionId}`;
}

export function turnKeyOf(sessionKey: string, turnIndex: number): string {
  return `${sessionKey}:${turnIndex}`;
}

export function toolCallKeyOf(turnKey: string, callIndex: number): string {
  return `${turnKey}:${callIndex}`;
}

// Unknown stays null (constraint 6) so the UI can report coverage.
function figure(count: TokenCount): number | null {
  return count.known ? count.value : null;
}

function isEstimated(count: TokenCount): boolean {
  return count.known && count.estimated === true;
}

function validTime(value: string | undefined): Date | undefined {
  const time = value ? new Date(value) : undefined;
  return time && !Number.isNaN(time.getTime()) ? time : undefined;
}

function sessionRow(source: ProviderSessions, session: Session, attribution: Attribution): InsightSessionRow {
  const validStart = validTime(session.startedAt);
  const lastTurnAt = latestTurnStart(session.turns.map((turn) => turn.startedAt));
  return {
    key: sessionKeyOf(source.providerId, session.id),
    providerId: source.providerId,
    providerLabel: source.providerLabel,
    sessionId: session.id,
    title: session.title,
    model: session.model,
    ...(session.startedAt ? { startedAt: session.startedAt } : {}),
    ...(toolCallsUnavailableReason(session) ? { toolCallsUnavailable: true } : {}),
    ...(validStart ? { date: validStart.toISOString().slice(0, 10), hour: validStart.getUTCHours() } : {}),
    ...(lastTurnAt ? { lastTurnAt } : {}),
    ...attributionRowFields(attribution),
  };
}

// Step 10.19 (plan §4.5): a turn that ran subagents gets one line per part
// (main agent, then each run), each priced on its own model in the turn's
// channel and scope, and attributed to its model's vendor.
function costLinesFor(source: ProviderSessions, session: Session, turn: Turn, attributor: RowAttributor, attribution: Attribution, pricer: TurnPricer): CostLine[] | undefined {
  return turnLinesOf(turn.usage)?.map(({ usage, subagent }) => {
    const lineTurn: Turn = { ...turn, usage };
    const { vendor } = attributor.turn(source.providerId, session, lineTurn);
    return {
      model: usage.model,
      uncachedInput: figure(usage.uncachedInput),
      cacheWrite: figure(usage.cacheWrite),
      cacheRead: figure(usage.cacheRead),
      reasoning: figure(usage.reasoning),
      output: figure(usage.output),
      aiCredits: figure(usage.costAiCredits),
      cost: pricer.figuresFor(source.providerId, session, lineTurn, attribution),
      subagent,
      vendorId: vendor.known ? vendor.vendorId : null,
      ...(vendor.known ? {} : { vendorUnknownReason: vendor.reason }),
    };
  });
}

function turnRow(
  sessionKey: string,
  session: Session,
  turn: Turn,
  toolCallsUnknown: boolean,
  attribution: Attribution,
  cost: TurnCostFigures,
  lines: CostLine[] | undefined,
): InsightTurnRow {
  const { usage } = turn;
  const time = validTime(turn.startedAt) ?? validTime(session.startedAt);
  const counts = [usage.uncachedInput, usage.cacheWrite, usage.cacheRead, usage.reasoning, usage.output, usage.costAiCredits];
  return {
    key: turnKeyOf(sessionKey, turn.index),
    sessionKey,
    turnIndex: turn.index,
    model: usage.model,
    ...(turn.triggeredEvent ? { triggeredEvent: turn.triggeredEvent } : {}),
    uncachedInput: figure(usage.uncachedInput),
    cacheWrite: figure(usage.cacheWrite),
    cacheRead: figure(usage.cacheRead),
    reasoning: figure(usage.reasoning),
    output: figure(usage.output),
    aiCredits: figure(usage.costAiCredits),
    estimated: counts.some(isEstimated),
    toolCallCount: toolCallsUnknown ? null : turn.toolCalls.length,
    ...attributionRowFields(attribution),
    ...(time ? { date: time.toISOString().slice(0, 10), at: time.toISOString() } : {}),
    cost,
    ...(lines ? { lines } : {}),
  };
}

// One row for the session's spend between turns: after its turns, dated at
// the last turn's start (else the session's), in the session's repository
// and project, sold by GitHub Copilot, with only the billed figure known.
function betweenTurnsRow(sessionKey: string, session: Session, aiCredits: number, attribution: Attribution): InsightTurnRow {
  const time = validTime(session.turns.at(-1)?.startedAt) ?? validTime(session.startedAt);
  const { repositoryKey, unattributedReason, projectId } = attributionRowFields(attribution);
  return {
    key: `${sessionKey}:between`,
    sessionKey,
    turnIndex: session.turns.length,
    model: BETWEEN_TURNS_MODEL_ID,
    uncachedInput: null,
    cacheWrite: null,
    cacheRead: null,
    reasoning: null,
    output: null,
    aiCredits,
    estimated: false,
    toolCallCount: null,
    repositoryKey,
    ...(unattributedReason !== undefined ? { unattributedReason } : {}),
    projectId,
    vendorId: null,
    vendorUnknownReason: BETWEEN_TURNS_VENDOR_UNKNOWN_REASON,
    channel: CHANNEL.githubCopilot,
    ...(time ? { date: time.toISOString().slice(0, 10), at: time.toISOString() } : {}),
    cost: {
      billed: { known: true, amount: aiCredits, currency: "AI_CREDITS", basis: "billed" },
      reported: unknownCost(BETWEEN_TURNS_REPORTED_UNKNOWN_REASON),
      priced: unknownCost(BETWEEN_TURNS_PRICED_UNKNOWN_REASON),
    },
    betweenTurns: true,
  };
}

function toolCallRow(turnKey: string, call: ToolCallRecord, callIndex: number): InsightToolCallRow {
  const commandText = call.shell?.command ?? call.argsSummary;
  const command = commandText ? excerptOf(commandText, MAX_EVIDENCE_EXCERPT_LENGTH) : "";
  const program = call.shell?.program;
  const failureCategory = call.outcome?.failureCategory;
  return {
    key: toolCallKeyOf(turnKey, callIndex),
    turnKey,
    name: call.name,
    kind: call.kind ?? resolveToolKind(call.name),
    ...(program ? { program } : {}),
    status: statusOf(call),
    ...(failureCategory ? { failureCategory } : {}),
    ...(command ? { command } : {}),
    ...(call.startedAt ? { startedAt: call.startedAt } : {}),
    ...(call.durationMs !== undefined ? { durationMs: call.durationMs } : {}),
    ...(call.origin ? { origin: call.origin } : {}),
  };
}

// Session cache §13: the cost projection builds no tool-call rows.
export interface InsightRowsOptions {
  toolCalls?: boolean;
}

// Step 15.6: each turn row carries its billed, reported and priced
// figures; each session row their per-basis totals with coverage.
export function buildInsightRows(
  sources: ProviderSessions[],
  attributor: RowAttributor = UNCONFIGURED,
  pricer: TurnPricer = UNPRICED,
  options: InsightRowsOptions = {},
): InsightRows {
  const withToolCalls = options.toolCalls ?? true;
  const rows: InsightRows = { sessions: [], turns: [], toolCalls: [] };
  for (const source of sources) {
    for (const session of source.sessions) {
      const sessionKey = sessionKeyOf(source.providerId, session.id);
      const turnCosts: TurnCostFigures[] = [];
      const sessionAttribution = attributor.session(source.providerId, session);
      const row = sessionRow(source, session, sessionAttribution);
      rows.sessions.push(row);
      for (const turn of session.turns) {
        const turnKey = turnKeyOf(sessionKey, turn.index);
        const unknownCalls = turnToolCallsUnavailableReason(session, turn) !== undefined;
        const attribution = attributor.turn(source.providerId, session, turn);
        const cost = pricer.figuresFor(source.providerId, session, turn, attribution);
        turnCosts.push(cost);
        const lines = costLinesFor(source, session, turn, attributor, attribution, pricer);
        rows.turns.push(turnRow(sessionKey, session, turn, unknownCalls, attribution, cost, lines));
        if (withToolCalls) turn.toolCalls.forEach((call, callIndex) => rows.toolCalls.push(toolCallRow(turnKey, call, callIndex)));
      }
      // All-or-nothing: an unknown session cost never meets an amount between turns.
      const between = session.costAiCredits.known ? session.betweenTurnsSpend : undefined;
      const betweenRow = between ? betweenTurnsRow(sessionKey, session, between.aiCredits, sessionAttribution) : undefined;
      if (betweenRow) rows.turns.push(betweenRow);
      row.cost = costBasisTotals(turnCosts, betweenRow?.cost ? [betweenRow.cost] : []);
    }
  }
  return rows;
}
