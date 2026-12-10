// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { addRoundUsages, type MessageContentPart, type TurnInspectorDetail, type UsageOutsideRounds } from "@agent-cost-analyzer/domain";
import type { AgentTraceUsage } from "../../agent-traces/agent-traces-reader.js";
import { extractLlmRequestUsage } from "../../jsonl/llm-request-extractor.js";
import type { JsonlEnvelope } from "../../jsonl/main-jsonl-reader.js";
import { requestRoundUsage } from "../../jsonl/session-usage-spans.js";
import { buildContentPart } from "../build-content-parts.js";

type Round = TurnInspectorDetail["rounds"][number];
type RequestRound = Round["request"];
type ResponseRound = Round["response"];

function partsOrEmpty(raw: unknown): MessageContentPart[] {
  return raw === undefined ? [] : [buildContentPart(raw)];
}

// Confirmed against this machine's own real, unredacted main.jsonl: both
// `llm_request.attrs.inputMessages` and `agent_response.attrs.response` are
// JSON-*encoded strings* of a message array (`[{role, parts: [...]}, ...]`),
// not raw arrays — a second layer of stringification on top of the
// already-JSON `main.jsonl` line. Returns null (not a throw) for anything
// that isn't a JSON-encoded array, so callers can fall back to best-effort
// raw-text display for an older/unrecognized shape.
function parseMessageArray(raw: unknown): unknown[] | null {
  const value = typeof raw === "string" ? tryParseJson(raw) : raw;
  return Array.isArray(value) ? value : null;
}

function tryParseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// A message's real shape (confirmed live) is `{ role, parts: [...] }`, each
// part `{ type, ... }` — "text"/"reasoning" parts carry a `content` string,
// "tool_call"/"tool_call_response" parts carry structured fields instead
// (id, name, arguments / response) with no single string field, so those
// are stringified whole via buildContentPart's own defensive fallback.
function partToContentPart(part: unknown): MessageContentPart {
  if (typeof part === "object" && part !== null) {
    const obj = part as Record<string, unknown>;
    if ((obj.type === "text" || obj.type === "reasoning") && typeof obj.content === "string") {
      return buildContentPart(obj.content);
    }
  }
  return buildContentPart(part);
}

function messageToContentParts(message: unknown): MessageContentPart[] {
  if (typeof message === "object" && message !== null) {
    const parts = (message as Record<string, unknown>).parts;
    if (Array.isArray(parts)) {
      return parts.map(partToContentPart);
    }
  }
  // Older/unrecognized shape — best-effort rather than silently dropped.
  return [buildContentPart(message)];
}

function responseContentParts(raw: unknown): MessageContentPart[] {
  const messages = parseMessageArray(raw);
  if (messages) {
    return messages.flatMap(messageToContentParts);
  }
  return partsOrEmpty(raw);
}

function buildToolCallPart(envelope: JsonlEnvelope): Round["request"]["toolCalls"][number] {
  const name = envelope.name ?? "unknown tool";
  const args = envelope.attrs?.args;
  const result = envelope.attrs?.result;
  return {
    name,
    args: args === undefined ? [] : [buildContentPart(args, { toolName: name })],
    result: result === undefined ? [] : [buildContentPart(result, { toolName: name })],
  };
}

export const REQUESTS_OUTSIDE_ROUNDS_REASON =
  "Copilot Chat's debug log has llm_request spans in this turn with no agent_response after them (a helper agent's request, such as the todo list or the conversation summary, or one that was cut off). The turn counts them; no round shows them.";

// The spans no round shows, with the usage the turn counts for them (an
// unreadable span counts for neither); undefined when there are none.
function usageOutsideRounds(
  unpaired: JsonlEnvelope[],
  agentTraceUsage: ReadonlyMap<string, AgentTraceUsage>,
): UsageOutsideRounds | undefined {
  const usages = unpaired
    .map(extractLlmRequestUsage)
    .filter((usage) => usage !== null)
    .map((usage) => requestRoundUsage(usage, agentTraceUsage));
  return usages.length === 0 ? undefined : { records: usages.length, reason: REQUESTS_OUTSIDE_ROUNDS_REASON, usage: addRoundUsages(usages) };
}

// envelopes -> TurnInspectorDetail: splits the span into rounds at each
// llm_request/agent_response pair; tool calls
// between one agent_response and the next llm_request belong to the round
// that follows, matching the log's own ordering. Each round's usage is its
// llm_request span's (task 6.3); a span no response follows is no round, and
// its usage is shown outside the rounds. `agentTraceUsage` is agent-traces.db's
// cache writes and reasoning by response id (Phase 8.5), empty without it.
export function buildTurnInspectorDetail(
  turnIndex: number,
  turnEnvelopes: JsonlEnvelope[],
  previousInputMessagesLength: number,
  agentTraceUsage: ReadonlyMap<string, AgentTraceUsage> = new Map(),
): TurnInspectorDetail {
  const first = turnEnvelopes[0];
  const userMessage =
    first?.type === "user_message" ? partsOrEmpty(first.attrs?.content) : [];

  const rounds: Round[] = [];
  const unpaired: JsonlEnvelope[] = [];
  let pendingToolCalls: RequestRound["toolCalls"] = [];
  let pendingRequest: { round: RequestRound; span: JsonlEnvelope } | null = null;
  let prevLength = previousInputMessagesLength;
  let roundIndex = 0;

  for (const envelope of turnEnvelopes) {
    if (envelope.type === "tool_call") {
      pendingToolCalls.push(buildToolCallPart(envelope));
      continue;
    }

    if (envelope.type === "llm_request") {
      if (pendingRequest) {
        unpaired.push(pendingRequest.span);
      }
      const rawInputMessages = envelope.attrs?.inputMessages;
      const messages = parseMessageArray(rawInputMessages);
      pendingRequest = {
        round: {
          index: roundIndex,
          addedMessages: messages
            ? messages.slice(prevLength).flatMap(messageToContentParts)
            : partsOrEmpty(rawInputMessages),
          toolCalls: pendingToolCalls,
        },
        span: envelope,
      };
      pendingToolCalls = [];
      if (messages) {
        prevLength = messages.length;
      }
      continue;
    }

    if (envelope.type === "agent_response" && pendingRequest) {
      const reasoning = envelope.attrs?.reasoning;
      const response: ResponseRound = {
        index: roundIndex,
        response: responseContentParts(envelope.attrs?.response),
        ...(reasoning !== undefined ? { reasoning: partsOrEmpty(reasoning) } : {}),
      };
      rounds.push({
        request: pendingRequest.round,
        response,
        usage: requestRoundUsage(extractLlmRequestUsage(pendingRequest.span), agentTraceUsage),
      });
      pendingRequest = null;
      roundIndex += 1;
    }
  }
  if (pendingRequest) {
    unpaired.push(pendingRequest.span);
  }

  const outside = usageOutsideRounds(unpaired, agentTraceUsage);
  return { turnIndex, userMessage, rounds, ...(outside ? { usageOutsideRounds: outside } : {}) };
}
