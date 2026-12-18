// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { z } from "zod";
import { betweenTurnsSpendSchema } from "./between-turns.js";
import { turnCostFiguresSchema } from "./cost-figure.js";
import { subagentTokensSchema } from "./subagent-summary.js";
import { systemPromptComponentSchema } from "./system-prompt-component.js";
import { tokenCountSchema } from "./token-count.js";
import { toolInventoryEntrySchema } from "./tool-inventory-entry.js";
import { turnSchema } from "./turn.js";
import { harnessSchema } from "./vendor-profile.js";
import { sessionWorkspaceSchema } from "./workspace.js";

// Which Copilot store a VS Code session came from: the classic chat session
// store, or VS Code's Agent Host (1.143+), which records tokens and AI
// Credits per turn; its turn text, tool calls and system prompt come from
// the Copilot CLI event log (see copilotEventLog).
export const copilotHarnessSchema = z.enum(["local", "agent-host"]);

export type CopilotHarness = z.infer<typeof copilotHarnessSchema>;

// Agent Host sessions only (step 10.14): whether the Copilot CLI event log,
// which holds their turn text, tool calls and system prompt, was read. Only
// "read" makes an empty tool-call list mean "no calls"; the others carry the
// reason they're unknown. Absent on a list summary, which never opens the log.
export const copilotEventLogStatusSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("read") }),
  z.object({ status: z.literal("missing"), reason: z.string() }),
  z.object({ status: z.literal("unreadable"), reason: z.string() }),
]);

export type CopilotEventLogStatus = z.infer<typeof copilotEventLogStatusSchema>;

// Step 10.19 (D12): the AI Credits a classic session's subagent runs added to
// its total, for the Sessions view tooltip and the KPI tile. Unknown when any
// run is (constraint 6). Absent: no run was read.
export const subagentSpendSchema = z.object({
  runs: z.number().int().nonnegative(),
  costAiCredits: tokenCountSchema,
  // Step CS4 (D13): tokens and a priced cost, so a provider without AI
  // Credits shows a figure. Absent: not computed (Copilot classic).
  tokens: subagentTokensSchema.optional(),
  cost: turnCostFiguresSchema.optional(),
});

export type SubagentSpend = z.infer<typeof subagentSpendSchema>;

export const sessionSchema = z.object({
  id: z.string(),
  mode: z.enum(["learn", "analyze"]),
  providerId: z.string().optional(), // Analyze mode only — id of the log provider that produced this session
  title: z.string(),
  model: z.string(),
  turns: z.array(turnSchema),
  turnCount: z.number(),
  costAiCredits: tokenCountSchema,
  subagentSpend: subagentSpendSchema.optional(), // classic Copilot sessions only
  // Agent Host sessions only: the AI Credits the running total counts and no
  // turn does. Absent: nothing between turns. costAiCredits is the turns'
  // sum plus this amount.
  betweenTurnsSpend: betweenTurnsSpendSchema.optional(),
  systemPrompt: z.array(systemPromptComponentSchema).optional(), // Analyze mode only
  // pi sessions only: set when the system prompt shown is not the exact one sent (what is missing, and how to get it).
  systemPromptNote: z.string().optional(),
  toolInventory: z.array(toolInventoryEntrySchema).optional(), // Analyze mode only
  usageDataAvailable: z.boolean(),
  // pi branches only (D27): the leading requests this branch shares with an
  // earlier branch of the same file (leaf order); detectors count them once,
  // under that earlier branch. Absent: none shared.
  sharedPrefixRequests: z.number().int().nonnegative().optional(),
  category: z.string().optional(), // Learn mode only — authored per fixture
  // Learn mode only: set when the scenario applies to exactly one harness, so
  // a list can label it. Absent: it applies to several.
  onlyHarness: harnessSchema.optional(),
  startedAt: z.string().optional(), // Analyze mode only — ISO date from sessions.created_at
  copilotHarness: copilotHarnessSchema.optional(), // VS Code (Copilot) sessions only
  copilotEventLog: copilotEventLogStatusSchema.optional(), // Agent Host sessions only
  // Analyze mode only (Phase 15 step 15.1): the folder the session ran in,
  // or why it is unknown. Absent where the provider has not reported it.
  workspace: sessionWorkspaceSchema.optional(),
  // mitmproxy only (step 15.4): the capture file the session was read from,
  // so a projects-file capture rule can assign it to a repository. A local
  // path: no MCP tool or export returns it.
  capture: z.object({ filePath: z.string().min(1) }).optional(),
});

export type Session = z.infer<typeof sessionSchema>;
