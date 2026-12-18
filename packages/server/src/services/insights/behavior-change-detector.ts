// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { costLinesOf, isTurnRow, type FindingSeverity, type InsightFinding, type InsightSessionRow, type ToolCallOrigin } from "@agent-cost-analyzer/domain";
import { UNREAD_RUNS_MODEL } from "../pricing/turn-cost-lines.js";
import { indexRows, type DetectorInput, type FindingDetector } from "./finding-detector.js";

// First appearance of a program, tool or model after a baseline window
// (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/insights-dashboard.md §4.3): "the agent started doing
// something it never did before".

const MIN_BASELINE = 3;
const BASELINE_SHARE = 0.25;

// Programs whose first use deserves a slightly louder signal.
const RISKY_PROGRAMS = new Set(["nc", "ncat", "netcat", "socat", "ssh", "scp", "curl", "wget", "sudo", "base64", "crontab", "chmod"]);

type Dimension = "program" | "tool" | "model";

interface Occurrence {
  dimension: Dimension;
  value: string;
  turnIndex?: number;
  toolCallKey?: string;
  at?: string;
  origin?: ToolCallOrigin;
}

// A tool or program is judged only against sessions with known tool calls.
function whyFirstUse(dimension: Dimension, earlier: number, earlierWithKnownCalls: number, since: string): string {
  return dimension === "model" || earlierWithKnownCalls === earlier
    ? `Not used in any of the ${earlier} earlier sessions (since ${since}).`
    : `Not used in any of the ${earlierWithKnownCalls} earlier sessions with known tool calls (since ${since}).`;
}

// Step 10.20: a first use by a subagent run says so; the title stays the rule's.
function whyOf(occurrence: Occurrence, reason: string): string {
  return occurrence.origin?.kind === "subagent" ? `Used by subagent run ${occurrence.origin.label.replace(/^(?:runSubagent|Agent)-/, "")}. ${reason}` : reason;
}

export class BehaviorChangeDetector implements FindingDetector {
  detect({ rows }: DetectorInput): InsightFinding[] {
    const index = indexRows(rows);
    const dated = rows.sessions
      .filter((session): session is InsightSessionRow & { startedAt: string } => session.startedAt !== undefined)
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    const baselineSize = Math.max(MIN_BASELINE, Math.ceil(dated.length * BASELINE_SHARE));
    if (dated.length <= baselineSize) {
      return [];
    }

    function occurrencesOf(session: InsightSessionRow & { startedAt: string }): Occurrence[] {
      const occurrences: Occurrence[] = [{ dimension: "model", value: session.model, at: session.startedAt }];
      // Spend between turns has no model of its own: never a first use.
      for (const turn of (index.turnsBySession.get(session.key) ?? []).filter(isTurnRow)) {
        occurrences.push({ dimension: "model", value: turn.model, turnIndex: turn.turnIndex, at: session.startedAt });
        // Step 10.19: the models of the turn's subagent runs, too (not runs
        // the reader couldn't read: their model is unknown).
        for (const line of costLinesOf(turn)) {
          if (line.subagent && line.model === UNREAD_RUNS_MODEL) continue;
          occurrences.push({ dimension: "model", value: line.model, turnIndex: turn.turnIndex, at: session.startedAt });
        }
        for (const call of index.callsByTurn.get(turn.key) ?? []) {
          const where = { turnIndex: turn.turnIndex, toolCallKey: call.key, at: call.startedAt ?? session.startedAt, ...(call.origin ? { origin: call.origin } : {}) };
          occurrences.push({ dimension: "tool", value: call.name, ...where });
          if (call.program) {
            occurrences.push({ dimension: "program", value: call.program, ...where });
          }
        }
      }
      return occurrences;
    }

    // Tool and program first-use is judged only against sessions whose tool
    // calls are known; an Agent Host session says nothing about them.
    const callsKnown = (session: InsightSessionRow) => !session.toolCallsUnavailable;
    const seen = new Set<string>();
    const remember = (occurrence: Occurrence) => seen.add(`${occurrence.dimension}:${occurrence.value}`);
    dated.slice(0, baselineSize).forEach((session) => occurrencesOf(session).forEach(remember));
    const since = dated[0]!.startedAt.slice(0, 10);

    const findings: InsightFinding[] = [];
    dated.slice(baselineSize).forEach((session, offset) => {
      const earlier = baselineSize + offset;
      const earlierWithKnownCalls = dated.slice(0, earlier).filter(callsKnown).length;
      for (const occurrence of occurrencesOf(session)) {
        if (seen.has(`${occurrence.dimension}:${occurrence.value}`)) {
          continue;
        }
        remember(occurrence);
        const severity: FindingSeverity =
          occurrence.dimension === "program" && RISKY_PROGRAMS.has(occurrence.value) ? "low" : "info";
        findings.push({
          key: `${session.key}:behavior.new-${occurrence.dimension}:${occurrence.value}`,
          sessionKey: session.key,
          ...(occurrence.turnIndex !== undefined ? { turnIndex: occurrence.turnIndex } : {}),
          ...(occurrence.toolCallKey ? { toolCallKey: occurrence.toolCallKey } : {}),
          kind: "behavior-change",
          category: `new-${occurrence.dimension}`,
          severity,
          ruleId: `behavior.new-${occurrence.dimension}`,
          title: `First use of ${occurrence.dimension} \`${occurrence.value}\``,
          ...(occurrence.at ? { at: occurrence.at } : {}),
          why: whyOf(occurrence, whyFirstUse(occurrence.dimension, earlier, earlierWithKnownCalls, since)),
          ...(occurrence.origin?.kind === "subagent" ? { origin: occurrence.origin } : {}),
        });
      }
    });
    return findings;
  }
}
