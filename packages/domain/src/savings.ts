// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { z } from "zod";
import { currencySchema, pricingModeSchema } from "./cost-figure.js";
import { tokenCountSchema, type TokenCount } from "./token-count.js";

// Phase 16 step SR1 (docs/plans/savings-report.md §5.2, §7): a ranked list of
// changes that would cost less, each with an amount that is a range, an upper
// bound or Simulated, never a bare number, and an unknown amount carries its
// reason, never 0 (architecture-reference.md constraint 6). Amounts are a quantity, so
// they live here and not on InsightFinding (D2).

const count = z.number().int().nonnegative();

// Names from logs (tool, MCP server, program) are capped before they reach a
// report (threat-model: log-derived names).
export const MAX_SAVINGS_NAME_LENGTH = 80;

export const savingsOpportunityKindSchema = z.enum([
  "unused-tools",
  "idle-cache-expiry",
  "unexplained-cache-break",
  "model-switch",
  "failed-tool-calls",
  "cheaper-model",
]);

// priced: a counterfactual priced from the price book (it cannot be billed);
// simulated: a Phase 14 replay on another model (assumption A1).
export const savingsBasisSchema = z.enum(["priced", "simulated"]);
export const savingsLabelSchema = z.enum(["range", "upper-bound", "simulated"]);

const knownSavingsAmountSchema = z.object({
  known: z.literal(true),
  currency: currencySchema,
  low: z.number().nonnegative(),
  high: z.number().nonnegative(),
  basis: savingsBasisSchema,
  label: savingsLabelSchema,
  priceVersionIds: z.array(z.string().min(1)).min(1),
  // The user-added subset of priceVersionIds (1.0 V2, threat-model 5.10); omitted when none.
  userPriceVersionIds: z.array(z.string().min(1)).min(1).optional(),
});

const unknownSavingsAmountSchema = z.object({ known: z.literal(false), reason: z.string().min(1) });

export const savingsAmountSchema = z.discriminatedUnion("known", [knownSavingsAmountSchema, unknownSavingsAmountSchema]).superRefine((amount, ctx) => {
  if (!amount.known) return;
  if (amount.low > amount.high) {
    ctx.addIssue({ code: "custom", path: ["low"], message: "low cannot exceed high" });
  }
  if ((amount.basis === "simulated") !== (amount.label === "simulated")) {
    ctx.addIssue({ code: "custom", path: ["label"], message: "a simulated amount carries the simulated label, and only a simulated amount does" });
  }
  if (amount.label === "upper-bound" && amount.low !== 0) {
    ctx.addIssue({ code: "custom", path: ["low"], message: "an upper bound claims no lower bound, so low is 0" });
  }
});

// V24 (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/savings-increment-3.md §4, D22): the session's start and its
// own saving over the window. Both are optional and additive: no start time
// reads "date unknown", and an unknown saving carries its reason, never 0.
export const savingsSessionRefSchema = z.object({
  providerId: z.string().min(1),
  sessionId: z.string().min(1),
  startedAt: z.iso.datetime({ offset: true }).optional(),
  perWindow: savingsAmountSchema.optional(),
});

// Counts behind the saving. Null is unknown, never 0.
export const savingsEvidenceSchema = z.object({
  sessions: count,
  requests: count.nullable(),
  // Per-tool or lost tokens; a local-tokenizer count says `estimated`.
  tokens: tokenCountSchema.nullable(),
  // Breaks, failed calls: whatever the opportunity counts.
  occurrences: count.nullable(),
});

// V26 (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/savings-increment-3.md §6, D26): one unused tool's definition
// tokens per request (averaged over the sessions that loaded it) and how many
// sessions that was. Known tokens are a local-tokenizer estimate (D12); an
// unknown count carries its reason, never 0.
export const MAX_SAVINGS_TOOLS = 20;
export const savingsToolSchema = z.object({
  name: z.string().min(1).max(MAX_SAVINGS_NAME_LENGTH),
  tokens: tokenCountSchema,
  sessions: count.min(1),
});

// The tools a list leaves out and what they come to: the row's tokens minus the
// listed ones. Null tokens when that can't be said honestly (the row's total or
// a listed tool's count is unknown, the per-tool averages already pass the
// total, or a listed tool was loaded in fewer sessions than the row has: its
// average is over those sessions only, so the difference would misstate the
// rest, D35): the caller shows the count only, never a 0.
export function unlistedTools(listed: readonly SavingsTool[], toolsTotal: number, total: TokenCount | null, rowSessions: number): { count: number; tokens: number | null } {
  const count = Math.max(0, toolsTotal - listed.length);
  if (count === 0 || total === null || !total.known) return { count, tokens: null };
  let sum = 0;
  for (const tool of listed) {
    if (!tool.tokens.known || tool.sessions !== rowSessions) return { count, tokens: null };
    sum += tool.tokens.value;
  }
  return { count, tokens: total.value >= sum ? total.value - sum : null };
}

export const savingsCoverageSchema = z
  .object({
    sessionsInWindow: count,
    sessionsAnalysed: count,
    notAnalysed: z.array(z.object({ reason: z.string().min(1), sessions: count })),
  })
  .refine((coverage) => coverage.sessionsAnalysed <= coverage.sessionsInWindow, { message: "sessionsAnalysed cannot exceed sessionsInWindow", path: ["sessionsAnalysed"] });

// Action text is a fixed template; its parameters are numbers, model ids and
// capped names only (savings-actions.ts).
export const savingsActionParamsSchema = z.record(z.string().min(1), z.union([z.number(), z.string().max(MAX_SAVINGS_NAME_LENGTH)]));

const savingsCount = count;

// A cheaper-model replay's own checks, carried with the saving (§7: it always
// shows assumption A1 and the self-check). Counts only; the assumption texts
// are the replay's fixed sentences.
export const savingsSimulationSchema = z
  .object({
    model: z.string().min(1).max(MAX_SAVINGS_NAME_LENGTH),
    selfCheck: z
      // At least one request compared: a self-check of none would read as 0%.
      .object({ requests: savingsCount.min(1), matching: savingsCount, passed: z.boolean() })
      .refine((check) => check.matching <= check.requests, { message: "matching cannot exceed requests", path: ["matching"] }),
    coverage: z
      .object({ turns: savingsCount, replayedTurns: savingsCount, requests: savingsCount, replayedRequests: savingsCount })
      .refine((coverage) => coverage.replayedTurns <= coverage.turns && coverage.replayedRequests <= coverage.requests, { message: "a replay cannot cover more than there is", path: ["replayedTurns"] }),
    assumptions: z.array(z.object({ id: z.string().min(1), text: z.string().min(1) })),
  })
  // §7: O6 always shows assumption A1 (same conversation, same token counts).
  .refine((simulation) => simulation.assumptions.some((assumption) => assumption.id === "A1"), { message: "a simulation carries assumption A1", path: ["assumptions"] });

export const savingsOpportunitySchema = z
  .object({
    key: z.string().min(1).max(MAX_SAVINGS_NAME_LENGTH * 2),
    kind: savingsOpportunityKindSchema,
    subject: z.string().min(1).max(MAX_SAVINGS_NAME_LENGTH),
    sessions: z.array(savingsSessionRefSchema),
    evidence: savingsEvidenceSchema,
    // Total over the window ÷ weeks in the window (D8), per currency.
    perWeek: savingsAmountSchema,
    perWindow: savingsAmountSchema,
    coverage: savingsCoverageSchema,
    actionParams: savingsActionParamsSchema,
    // The grouping or cause is a guess (e.g. an MCP server read from a `mcp_` name).
    inferred: z.boolean(),
    // cheaper-model only.
    simulation: savingsSimulationSchema.optional(),
    // unused-tools only: the largest tools of the group, and how many it has.
    tools: z.array(savingsToolSchema).optional(),
    toolsTotal: count.optional(),
  })
  .superRefine((opportunity, ctx) => {
    const { tools, toolsTotal } = opportunity;
    if ((tools !== undefined || toolsTotal !== undefined) && opportunity.kind !== "unused-tools") {
      ctx.addIssue({ code: "custom", path: ["tools"], message: "only an unused-tools opportunity carries tools" });
    }
    if (tools !== undefined) {
      if (tools.length > MAX_SAVINGS_TOOLS) {
        ctx.addIssue({ code: "custom", path: ["tools"], message: `at most ${MAX_SAVINGS_TOOLS} tools are listed` });
      }
      if (toolsTotal === undefined || toolsTotal < tools.length) {
        ctx.addIssue({ code: "custom", path: ["toolsTotal"], message: "toolsTotal is the group's tool count, so it is at least the number of tools listed" });
      }
      tools.forEach((tool, index) => {
        if (tool.tokens.known && tool.tokens.estimated !== true) {
          ctx.addIssue({ code: "custom", path: ["tools", index, "tokens"], message: "per-tool tokens are an estimate" });
        }
      });
    }
    if (opportunity.simulation !== undefined && opportunity.kind !== "cheaper-model") {
      ctx.addIssue({ code: "custom", path: ["simulation"], message: "only a cheaper-model opportunity carries a simulation" });
    }
    // SR16: the labels can't be dropped. A cheaper-model saving shows its
    // self-check and A1 (§7); unused-tools tokens are a local-tokenizer
    // estimate (D12).
    if (opportunity.kind === "cheaper-model" && opportunity.simulation === undefined) {
      ctx.addIssue({ code: "custom", path: ["simulation"], message: "a cheaper-model opportunity carries its simulation" });
    }
    const tokens = opportunity.evidence.tokens;
    if (opportunity.kind === "unused-tools" && tokens?.known === true && tokens.estimated !== true) {
      ctx.addIssue({ code: "custom", path: ["evidence", "tokens"], message: "unused-tools tokens are an estimate" });
    }
    // V24: a session's own saving is part of the row's, so it has the row's
    // basis, label and currency; a row with no known amount has no known part.
    opportunity.sessions.forEach((session, index) => {
      const part = session.perWindow;
      if (part === undefined || !part.known) return;
      const row = opportunity.perWindow;
      const path = ["sessions", index, "perWindow"];
      if (!row.known) {
        ctx.addIssue({ code: "custom", path, message: "a known session saving needs a known row amount: the row's is unknown" });
      } else if (part.currency !== row.currency) {
        ctx.addIssue({ code: "custom", path: [...path, "currency"], message: "a session saving has the row's currency" });
      } else if (part.basis !== row.basis) {
        ctx.addIssue({ code: "custom", path: [...path, "basis"], message: "a session saving has the row's basis" });
      } else if (part.label !== row.label) {
        ctx.addIssue({ code: "custom", path: [...path, "label"], message: "a session saving has the row's label" });
      }
    });
    // D3: a Simulated saving is never ranked with the priced ones, so the
    // kind and the basis must agree.
    for (const field of ["perWeek", "perWindow"] as const) {
      const amount = opportunity[field];
      if (!amount.known) continue;
      if ((opportunity.kind === "cheaper-model") !== (amount.basis === "simulated")) {
        ctx.addIssue({ code: "custom", path: [field], message: "only a cheaper-model opportunity is simulated, and it always is" });
      }
    }
  });

export const savingsWindowSchema = z.object({
  since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  days: z.number().int().positive(),
});

export const savingsNotAnalysedSchema = z.object({
  kind: savingsOpportunityKindSchema,
  providerId: z.string().min(1),
  reason: z.string().min(1),
  sessions: count,
});

// Sessions the whole report left out (over the session cap, unreadable log),
// listed once per report and not per kind. The reason is a fixed sentence.
export const savingsLeftOutSchema = z.object({
  providerId: z.string().min(1),
  reason: z.string().min(1),
  sessions: count,
});

export const savingsReportSchema = z
  .object({
    window: savingsWindowSchema,
    pricing: pricingModeSchema,
    // Ranked by the high end (D3), priced opportunities only. No grand total (D4).
    opportunities: z.array(savingsOpportunitySchema),
    // Their own unranked section.
    simulated: z.array(savingsOpportunitySchema),
    notAnalysed: z.array(savingsNotAnalysedSchema),
    // Absent when every session in the window was read.
    sessionsLeftOut: z.array(savingsLeftOutSchema).optional(),
  })
  .superRefine((report, ctx) => {
    if (report.opportunities.some((opportunity) => opportunity.kind === "cheaper-model")) {
      ctx.addIssue({ code: "custom", path: ["opportunities"], message: "a simulated opportunity is never in the ranked list" });
    }
    if (report.simulated.some((opportunity) => opportunity.kind !== "cheaper-model")) {
      ctx.addIssue({ code: "custom", path: ["simulated"], message: "the simulated section holds simulated opportunities only" });
    }
  });

export type SavingsTool = z.infer<typeof savingsToolSchema>;
export type SavingsOpportunityKind = z.infer<typeof savingsOpportunityKindSchema>;
export type SavingsBasis = z.infer<typeof savingsBasisSchema>;
export type SavingsLabel = z.infer<typeof savingsLabelSchema>;
export type SavingsSimulation = z.infer<typeof savingsSimulationSchema>;
export type SavingsAmount = z.infer<typeof savingsAmountSchema>;
export type SavingsEvidence = z.infer<typeof savingsEvidenceSchema>;
export type SavingsCoverage = z.infer<typeof savingsCoverageSchema>;
export type SavingsActionParams = z.infer<typeof savingsActionParamsSchema>;
export type SavingsOpportunity = z.infer<typeof savingsOpportunitySchema>;
export type SavingsLeftOut = z.infer<typeof savingsLeftOutSchema>;
export type SavingsNotAnalysed = z.infer<typeof savingsNotAnalysedSchema>;
export type SavingsReport = z.infer<typeof savingsReportSchema>;
export type SavingsWindow = z.infer<typeof savingsWindowSchema>;
export type SavingsSessionRef = z.infer<typeof savingsSessionRefSchema>;

// A row's coverage lists each reason once: entries with the same reason text
// merge into the first one's place with the summed count.
export function mergeNotAnalysedReasons(entries: SavingsCoverage["notAnalysed"]): SavingsCoverage["notAnalysed"] {
  const merged = new Map<string, number>();
  for (const { reason, sessions } of entries) merged.set(reason, (merged.get(reason) ?? 0) + sessions);
  return [...merged].map(([reason, sessions]) => ({ reason, sessions }));
}

// One gap phrase (count, then the reason) per merged reason. The reason's own full
// stop is dropped: the phrases are joined with a separator, and "found.;"
// reads as a typo. The user-visible wording is kept as it was.
export function notAnalysedGapTexts(coverage: SavingsCoverage): string[] {
  return mergeNotAnalysedReasons(coverage.notAnalysed).map((gap) => `${gap.sessions} not analysed: ${gap.reason.replace(/\.+$/, "")}`); // codespell:ignore analysed
}
