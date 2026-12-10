// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { z } from "zod";
import { failureCategorySchema, toolCallStatusSchema } from "./tool-call-outcome.js";
import { toolCallOriginSchema } from "./tool-call-origin.js";
import { toolKindSchema } from "./tool-call-record.js";
import { triggeredEventSchema } from "./turn.js";
import { turnUsageSchema } from "./turn-usage.js";
import { costFigureSchema, turnCostFiguresSchema } from "./cost-figure.js";
import { roundUsageTotalsSchema } from "./round-usage.js";

// Phase 9.12 (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/mcp-tools-v2.md §4/§6): one turn as the MCP
// get_turn tool returns it — free text redacted and bounded, tool calls
// reduced to their outcome and a bounded command excerpt.
export const turnViewToolCallSchema = z.object({
  name: z.string(),
  kind: toolKindSchema,
  status: toolCallStatusSchema,
  failureCategory: failureCategorySchema.optional(),
  exitCode: z.number().int().optional(),
  command: z.string().optional(),
  durationMs: z.number().optional(),
  origin: toolCallOriginSchema.optional(), // absent = main agent (step 10.20)
});

// Ledger v2 task 6.3: one model call's figures, compact for a client model's
// context: a number, or null when unknown (its reason is in the block's
// unavailableReasons), never 0.
const figure = z.number().nonnegative().nullable();
const turnViewRoundFiguresSchema = z.object({
  model: z.string(),
  uncachedInput: figure,
  cacheWrite: figure,
  cacheRead: figure,
  reasoning: figure,
  output: figure,
  aiCredits: figure,
  reportedCostUsd: figure.optional(), // pi's own cost; absent when the source logs none
  estimated: z.boolean(), // a figure here is a local-tokenizer estimate
});

export const turnViewRoundUsageSchema = z.object({
  // In request order, the first MAX_TURN_VIEW_ROUNDS of them.
  rounds: z.array(turnViewRoundFiguresSchema.extend({ index: z.number().int().nonnegative() })),
  totalRounds: z.number().int().nonnegative(),
  truncated: z.boolean(),
  // Every round, also those left out: each figure's known rounds summed, with how many know it.
  totals: roundUsageTotalsSchema,
  // Calls the turn counts that no round shows (helper agents, subagent calls, pi's tool-result usage).
  outsideRounds: turnViewRoundFiguresSchema.extend({ records: z.number().int().positive(), reason: z.string() }).optional(),
  unavailableReasons: z.array(z.string()),
});

export type TurnViewRoundUsage = z.infer<typeof turnViewRoundUsageSchema>;

export const turnViewSchema = z.object({
  sessionId: z.string(),
  providerId: z.string().optional(),
  turnIndex: z.number(),
  turnCount: z.number(),
  model: z.string(),
  triggeredEvent: triggeredEventSchema.optional(),
  userMessage: z.string(),
  userMessageTruncated: z.boolean(),
  assistantResponse: z.string(),
  assistantResponseTruncated: z.boolean(),
  explanation: z.string(),
  usage: turnUsageSchema,
  // Step 15.6: the turn's billed, reported and priced figures (the priced
  // one names its price versions), and which one totals use by default.
  cost: turnCostFiguresSchema,
  preferredCost: costFigureSchema,
  toolCalls: z.array(turnViewToolCallSchema),
  // Set when the provider doesn't record the turn's text / tool calls, so the
  // empty values read as "not available", not as "empty" / "no tool calls".
  textUnavailableReason: z.string().optional(),
  toolCallsUnavailableReason: z.string().optional(),
  // Ledger v2 task 6.3: usage per round (model request); the turn's own
  // figures are the rounds plus outsideRounds. Absent with a reason when the
  // rounds can't be read.
  roundUsage: turnViewRoundUsageSchema.optional(),
  roundUsageUnavailableReason: z.string().optional(),
});

export type TurnView = z.infer<typeof turnViewSchema>;
