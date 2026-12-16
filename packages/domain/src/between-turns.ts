// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { z } from "zod";

// VS Code Agent Host sessions (owner's decisions, 2026-12-16): background
// subagent runs can keep working between turns. Their AI Credits are in the
// session's running total (session.db's sessionTotalNanoAiu) but in no
// turn's, so the session is billed at the running total when it exceeds the
// sum of its turns, and the difference is this spend. Kept apart from
// subagentSpend, which counts runs inside turns (classic sessions only).
export const betweenTurnsSpendSchema = z
  .object({
    aiCredits: z.number().positive(), // the running total − the sum of the turns
    sessionTotalAiCredits: z.number().positive(), // the running total, = the session's costAiCredits
    reason: z.string().min(1),
  })
  .strict();

export type BetweenTurnsSpend = z.infer<typeof betweenTurnsSpendSchema>;

// The model of the one row per session that turn-keyed aggregates add for
// this spend: no model produced it as far as the store records.
export const BETWEEN_TURNS_MODEL_ID = "between-turns";
export const BETWEEN_TURNS_MODEL_NAME = "Between turns";

export function modelDisplayName(model: string): string {
  return model === BETWEEN_TURNS_MODEL_ID ? BETWEEN_TURNS_MODEL_NAME : model;
}

// The between-turns row counts in money totals only: every turn count,
// turn coverage, token measure and ranking of turns leaves it out. One
// predicate, so every aggregate excludes it the same way.
export function isTurnRow(row: { betweenTurns?: boolean }): boolean {
  return row.betweenTurns !== true;
}

// A cost total (or its coverage) of no turn can still hold a known amount:
// a session's spend between turns. Charts draw such a total at its amount,
// never as an idle 0.
export function holdsBetweenTurns(total: { betweenTurnsSessions?: number | undefined }): boolean {
  return (total.betweenTurnsSessions ?? 0) > 0;
}
