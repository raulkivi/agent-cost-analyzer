// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { z } from "zod";
import { failureCategorySchema, toolCallStatusSchema } from "./tool-call-outcome.js";
import { toolCallOriginSchema } from "./tool-call-origin.js";
import { toolKindSchema } from "./tool-call-record.js";
import { triggeredEventSchema } from "./turn.js";
import { addTurnCostFigures, costBasisTotalsSchema, turnCostFiguresSchema } from "./cost-figure.js";

// Phase 9.11 insights dashboard (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/insights-dashboard.md §3): a
// small star schema of flat, already-redacted rows across every provider.
// The browser's associative engine links them by key: sessions ← turns ←
// toolCalls, and sessions ← findings.

// null = unknown (constraint 6) — never 0, never omitted.
const tokenFigureSchema = z.number().nullable();

// Phase 15 step 15.4 (docs/plans/cost-by-repository-and-project.md §8, §9):
// who a row's cost belongs to and who sold it. Each is null when unknown,
// with its reason beside it (constraint 6): an Unattributed row keeps why
// (and is in no project), an unknown vendor or channel says why. A turn
// row is attributed by its own folder and model; a session row by the
// session's. `projectId: null` on an attributed row is "No project".
const attributionShape = {
  repositoryKey: z.string().min(1).nullable(),
  unattributedReason: z.string().min(1).optional(),
  projectId: z.string().min(1).nullable(),
  vendorId: z.string().min(1).nullable(),
  vendorUnknownReason: z.string().min(1).optional(),
  channel: z.string().min(1).nullable(),
  channelUnknownReason: z.string().min(1).optional(),
};

type AttributionFields = {
  repositoryKey: string | null;
  unattributedReason?: string;
  projectId: string | null;
  vendorId: string | null;
  vendorUnknownReason?: string;
  channel: string | null;
  channelUnknownReason?: string;
};

function checkAttribution(row: AttributionFields, ctx: z.RefinementCtx): void {
  const pairs: [keyof AttributionFields, keyof AttributionFields][] = [
    ["repositoryKey", "unattributedReason"],
    ["vendorId", "vendorUnknownReason"],
    ["channel", "channelUnknownReason"],
  ];
  for (const [value, reason] of pairs) {
    if ((row[value] === null) !== (row[reason] !== undefined)) {
      ctx.addIssue({ code: "custom", path: [reason], message: `${reason} is set exactly when ${value} is null` });
    }
  }
  if (row.repositoryKey === null && row.projectId !== null) {
    ctx.addIssue({ code: "custom", path: ["projectId"], message: "an Unattributed row is in no project" });
  }
}

export const insightSessionRowSchema = z.object({
  key: z.string(), // providerId:sessionId
  providerId: z.string(),
  providerLabel: z.string(),
  sessionId: z.string(),
  title: z.string(),
  model: z.string(),
  startedAt: z.string().optional(),
  date: z.string().optional(), // YYYY-MM-DD (UTC) from startedAt
  hour: z.number().int().min(0).max(23).optional(), // UTC hour from startedAt
  // The latest turn's own start (never the session's): what get_cost_rollup
  // flags a session active by.
  lastTurnAt: z.string().optional(),
  // The provider doesn't read this session's tool calls (Agent Host): its
  // empty tool-call list means unknown, not zero.
  toolCallsUnavailable: z.boolean().optional(),
  ...attributionShape,
  // Step 15.6: the session's turns summed per cost basis, with coverage.
  // The server always sets it; absent in data from before step 15.6.
  cost: costBasisTotalsSchema.optional(),
}).superRefine(checkAttribution);

export type InsightSessionRow = z.infer<typeof insightSessionRowSchema>;

// Step 10.19 (plan §4.5): one model's share of a turn that also ran subagents.
// The figures are the row's, split by the model that produced them; unknown
// stays null. A row's lines sum to the row.
export const costLineSchema = z.object({
  model: z.string(),
  uncachedInput: tokenFigureSchema,
  cacheWrite: tokenFigureSchema,
  cacheRead: tokenFigureSchema,
  reasoning: tokenFigureSchema,
  output: tokenFigureSchema,
  aiCredits: tokenFigureSchema,
  cost: turnCostFiguresSchema.optional(),
  subagent: z.boolean(), // a subagent run's line, not the main agent's
  // The vendor of this line's model, so a vendor breakdown credits a run's
  // vendor too; absent: the row's. null: unknown, with the reason.
  vendorId: z.string().min(1).nullable().optional(),
  vendorUnknownReason: z.string().min(1).optional(),
});

export type CostLine = z.infer<typeof costLineSchema>;

export const insightTurnRowSchema = z.object({
  key: z.string(),
  sessionKey: z.string(),
  turnIndex: z.number(),
  model: z.string(),
  triggeredEvent: triggeredEventSchema.optional(),
  uncachedInput: tokenFigureSchema,
  cacheWrite: tokenFigureSchema,
  cacheRead: tokenFigureSchema,
  reasoning: tokenFigureSchema,
  output: tokenFigureSchema,
  aiCredits: tokenFigureSchema,
  estimated: z.boolean(), // any figure on this turn is a local-tokenizer estimate
  toolCallCount: z.number().nullable(), // null: tool calls unknown
  ...attributionShape,
  // Step 15.6: YYYY-MM-DD (UTC) of the turn's own time, else the session's.
  date: z.string().optional(),
  // Step 15.11 (D6): the same instant as an ISO time, so statements can
  // bill by calendar day in their own time zone.
  at: z.string().optional(),
  // Step 15.6 (plan §5): the turn's billed, reported and priced figures,
  // each unknown with a reason, never 0. The server always sets it.
  cost: turnCostFiguresSchema.optional(),
  // Step 10.19: present only for turns that ran subagents.
  lines: z.array(costLineSchema).optional(),
  // The session's spend between turns (Agent Host), not a turn: at most one
  // per session, keyed `<sessionKey>:between`. Money totals count it; turn
  // counts, coverage, token measures and rankings of turns leave it out
  // (isTurnRow). Absent on every turn row.
  betweenTurns: z.literal(true).optional(),
}).superRefine(checkAttribution);

export type InsightTurnRow = z.infer<typeof insightTurnRowSchema>;

// The lines model-keyed consumers group by: the row's own lines, else the row
// itself as the one main-agent line.
export function costLinesOf(row: InsightTurnRow): CostLine[] {
  if (row.lines) {
    return row.lines;
  }
  return [
    {
      model: row.model,
      uncachedInput: row.uncachedInput,
      cacheWrite: row.cacheWrite,
      cacheRead: row.cacheRead,
      reasoning: row.reasoning,
      output: row.output,
      aiCredits: row.aiCredits,
      cost: row.cost,
      subagent: false,
    },
  ];
}

const LINE_FIGURES = ["uncachedInput", "cacheWrite", "cacheRead", "reasoning", "output", "aiCredits"] as const;

// Several lines as one (e.g. a turn's lines of one model): each figure is
// their sum, null when any line's is (never a partial sum); the model and
// vendor are the first line's.
export function mergeCostLines(lines: readonly CostLine[]): CostLine {
  const [first] = lines;
  if (first === undefined) throw new Error("mergeCostLines needs at least one line");
  if (lines.length === 1) return first;
  const figures = Object.fromEntries(
    LINE_FIGURES.map((field) => [field, lines.some((line) => line[field] === null) ? null : lines.reduce((sum, line) => sum + line[field]!, 0)]),
  ) as Pick<CostLine, (typeof LINE_FIGURES)[number]>;
  const costs = lines.flatMap((line) => (line.cost ? [line.cost] : []));
  return {
    model: first.model,
    ...figures,
    ...(costs.length === lines.length ? { cost: addTurnCostFigures(costs) } : {}),
    subagent: lines.every((line) => line.subagent),
    ...(first.vendorId !== undefined ? { vendorId: first.vendorId } : {}),
    ...(first.vendorUnknownReason !== undefined ? { vendorUnknownReason: first.vendorUnknownReason } : {}),
  };
}

// A part whose lines carry no cost figures: unknown, never the whole turn's.
const NO_LINE_COST = { known: false as const, reason: "This cost line carries no cost figures." };
const LINES_WITHOUT_COST = { billed: NO_LINE_COST, reported: NO_LINE_COST, priced: NO_LINE_COST };

// What a row needs to be split by its lines: an Insights turn row or a
// cost-cube row.
type LineFields = "model" | "uncachedInput" | "cacheWrite" | "cacheRead" | "reasoning" | "output" | "aiCredits" | "vendorId" | "vendorUnknownReason" | "cost" | "lines";
export type SplittableRow = Pick<InsightTurnRow, LineFields>;

// A row split by a key of its lines (e.g. their model): one copy of the row
// per key, in first-use order, with that key's lines merged as its figures,
// model, vendor and cost, and those lines kept, so a part can be split
// again. A row without lines is its own one part. A line without a vendor
// of its own has the row's.
export function splitRowByLines<R extends SplittableRow>(row: R, keyOf: (line: CostLine) => string): R[] {
  if (!row.lines) return [row];
  const groups = new Map<string, CostLine[]>();
  for (const line of row.lines) {
    const withVendor: CostLine =
      line.vendorId !== undefined
        ? line
        : { ...line, vendorId: row.vendorId, ...(row.vendorUnknownReason !== undefined ? { vendorUnknownReason: row.vendorUnknownReason } : {}) };
    const key = keyOf(withVendor);
    groups.set(key, [...(groups.get(key) ?? []), withVendor]);
  }
  return [...groups.values()].map((lines) => {
    const merged = mergeCostLines(lines);
    const part: R = {
      ...row,
      model: merged.model,
      uncachedInput: merged.uncachedInput,
      cacheWrite: merged.cacheWrite,
      cacheRead: merged.cacheRead,
      reasoning: merged.reasoning,
      output: merged.output,
      aiCredits: merged.aiCredits,
      vendorId: merged.vendorId ?? null,
      cost: merged.cost ?? LINES_WITHOUT_COST,
      lines,
    };
    // The part's vendor reason is its lines', never the row's.
    if (merged.vendorUnknownReason === undefined) delete part.vendorUnknownReason;
    else part.vendorUnknownReason = merged.vendorUnknownReason;
    return part;
  });
}

// One part per model the turn used: what a by-model total counts, so a
// turn counts once per model it used and each run's model gets its share.
export function splitByModel<R extends SplittableRow>(row: R): R[] {
  return splitRowByLines(row, (line) => line.model);
}

// One part per vendor the turn's models belong to.
export function splitByVendor<R extends SplittableRow>(row: R): R[] {
  return splitRowByLines(row, (line) => line.vendorId ?? "");
}

export const insightToolCallRowSchema = z.object({
  key: z.string(),
  turnKey: z.string(),
  name: z.string(),
  kind: toolKindSchema,
  program: z.string().optional(),
  status: toolCallStatusSchema,
  failureCategory: failureCategorySchema.optional(),
  command: z.string().optional(), // bounded + redacted server-side
  startedAt: z.string().optional(),
  durationMs: z.number().optional(),
  origin: toolCallOriginSchema.optional(), // absent = main agent (step 10.20)
});

export type InsightToolCallRow = z.infer<typeof insightToolCallRowSchema>;

// Step 15.10 adds "price-change": an observed price change (plan §6.4).
export const findingKindSchema = z.enum(["security", "anomaly", "behavior-change", "price-change"]);
export type FindingKind = z.infer<typeof findingKindSchema>;

export const findingSeveritySchema = z.enum(["info", "low", "medium", "high", "critical"]);
export type FindingSeverity = z.infer<typeof findingSeveritySchema>;

export const insightFindingSchema = z.object({
  key: z.string(),
  sessionKey: z.string(),
  turnIndex: z.number().optional(),
  toolCallKey: z.string().optional(),
  kind: findingKindSchema,
  category: z.string(), // detector-specific, e.g. "credential-access", "cost-outlier"
  severity: findingSeveritySchema,
  ruleId: z.string(),
  title: z.string(), // what happened
  at: z.string().optional(), // when (call timestamp, else session start)
  why: z.string(), // why it was flagged
  evidence: z.string().optional(), // redacted excerpt
  origin: toolCallOriginSchema.optional(), // the call's origin; absent = main agent (step 10.20)
});

export type InsightFinding = z.infer<typeof insightFindingSchema>;

export const insightProviderStatusSchema = z.object({
  id: z.string(),
  label: z.string(),
  available: z.boolean(),
  unavailableReason: z.string().optional(),
  sessionCount: z.number(),
  truncated: z.boolean(), // more sessions matched than the per-provider limit
  // How many matching sessions the limit left unread (set when truncated).
  sessionsLeftOut: z.number().int().nonnegative().optional(),
  error: z.string().optional(),
});

export type InsightProviderStatus = z.infer<typeof insightProviderStatusSchema>;

export const insightsDatasetSchema = z.object({
  generatedAt: z.string(),
  since: z.string().optional(),
  until: z.string().optional(),
  providers: z.array(insightProviderStatusSchema),
  sessions: z.array(insightSessionRowSchema),
  turns: z.array(insightTurnRowSchema),
  toolCalls: z.array(insightToolCallRowSchema),
  findings: z.array(insightFindingSchema),
  // Display names for the ids the rows carry (step 15.4); absent: show ids.
  projects: z.array(z.object({ id: z.string(), name: z.string() })).optional(),
  vendors: z.array(z.object({ id: z.string(), label: z.string() })).optional(),
});

export type InsightsDataset = z.infer<typeof insightsDatasetSchema>;

// Phase 9.12 (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/mcp-tools-v2.md §4): the MCP list_findings result —
// findings resolved to their session so a client never has to join keys.
export const enrichedFindingSchema = insightFindingSchema.extend({
  providerId: z.string(),
  sessionId: z.string(),
  sessionTitle: z.string(),
});

export type EnrichedFinding = z.infer<typeof enrichedFindingSchema>;

export const severityCountsSchema = z.object({
  info: z.number(),
  low: z.number(),
  medium: z.number(),
  high: z.number(),
  critical: z.number(),
});

export const findingsQueryResultSchema = z.object({
  generatedAt: z.string(),
  providers: z.array(insightProviderStatusSchema),
  total: z.number(), // matches before maxResults
  bySeverity: severityCountsSchema, // over all matches
  findings: z.array(enrichedFindingSchema), // most severe first
});

export type FindingsQueryResult = z.infer<typeof findingsQueryResultSchema>;
