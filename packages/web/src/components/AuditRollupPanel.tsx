// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useCallback, useState } from "react";
import type { AuditRollup } from "@agent-cost-analyzer/domain";
import { fetchAuditRollup, type RollupQuery } from "../api-client/audit.js";
import { valueBarsModel } from "../lib/bars-model.js";
import { HorizontalBars } from "../charts/HorizontalBars.js";
import { StackedColumns } from "../charts/StackedColumns.js";
import { outcomeColumnsModel } from "../lib/outcome-columns-model.js";
import { CATEGORY_LABELS, STATUS_META, failedCountOf, formatCompact, formatFailureRate } from "../lib/audit-format.js";
import { agentHostRollupNotIncluded } from "../lib/agent-host-unavailable.js";
import { useCancellableLoad } from "../lib/use-cancellable-load.js";
import { AsyncView, cancelledEmptyState } from "./ui/AsyncView.js";
import { Blueprint } from "./ui/Blueprint.js";
import { SegmentedControl } from "./ui/SegmentedControl.js";
import { StatTile } from "./ui/StatTile.js";

export type RangePreset = "7" | "30" | "90" | "all";

const RANGE_OPTIONS = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "all", label: "All time" },
] as const;

const FAILED_SERIES = [{ id: "failed", label: "Failed", color: STATUS_META.error.color }];
const PROGRAM_SERIES = [
  { id: "succeeded", label: "Succeeded", color: STATUS_META.success.color, pattern: STATUS_META.success.pattern },
  { id: "failed", label: "Failed", color: STATUS_META.error.color, pattern: STATUS_META.error.pattern },
];

interface AuditRollupPanelProps {
  onOpenSession: (sessionId: string) => void;
  loadRollup?: (query: RollupQuery, signal: AbortSignal) => Promise<AuditRollup>;
  now?: Date;
  // Controlled range: the panel shows this and reports a change through
  // onRangeChange. Without it the panel keeps the range itself.
  range?: RangePreset;
  onRangeChange?: (next: RangePreset) => void;
}

function queryFor(preset: RangePreset, now: Date): RollupQuery {
  if (preset === "all") {
    return {};
  }
  const since = new Date(now.getTime() - Number(preset) * 24 * 60 * 60 * 1000);
  return { since: since.toISOString().slice(0, 10) };
}

// Cross-session audit (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/tool-call-audit.md §11): how often the
// agent's tool calls fail over time, which commands fail repeatedly, and
// which sessions were worst — each session links to its own audit.
export function AuditRollupPanel({ onOpenSession, loadRollup = fetchAuditRollup, now, range, onRangeChange }: AuditRollupPanelProps) {
  const [own, setOwn] = useState<RangePreset>("30");
  const preset = range ?? own;
  const setPreset = (next: RangePreset) => {
    if (range === undefined) setOwn(next);
    onRangeChange?.(next);
  };
  // Captured once: a fresh `new Date()` per render would change the effect's
  // dependency every render and refetch forever.
  const [nowTime] = useState(() => (now ?? new Date()).getTime());

  // Cancellable (Cancel on the skeleton): see useCancellableLoad.
  const loadFor = useCallback(
    (signal: AbortSignal) => loadRollup(queryFor(preset, new Date(nowTime)), signal),
    [preset, loadRollup, nowTime],
  );
  const { state, cancel, retry } = useCancellableLoad(loadFor);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-4)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", flexWrap: "wrap" }}>
        <h3 style={{ margin: 0 }}>Tool-call audit across sessions</h3>
        <SegmentedControl name="audit-range" options={RANGE_OPTIONS} value={preset} onChange={setPreset} />
      </div>
      <AsyncView
        status={
          state.kind === "ready"
            ? state.data.sessionCount === 0
              ? "empty"
              : "ready"
            : state.kind === "cancelled"
              ? "empty"
              : state.kind
        }
        loadingText="Loading audit…"
        readyText="Audit loaded."
        skeleton="table"
        onCancel={cancel}
        error={state.kind === "error" ? { title: `Could not load the audit: ${state.message}`, onRetry: retry } : undefined}
        empty={
          state.kind === "cancelled"
            ? cancelledEmptyState(retry)
            : {
                title: "No sessions in this date range.",
                body:
                  state.kind === "ready" && state.data.sessionsWithUnknownToolCalls > 0
                    ? `No session with known tool calls started in this range. ${agentHostRollupNotIncluded(state.data.sessionsWithUnknownToolCalls)}`
                    : "No session with tool calls started in this range.",
                action: preset === "all" ? undefined : { label: "Show all time", onClick: () => setPreset("all") },
              }
        }
        partial={state.kind === "ready" ? partialNote(state.data) : undefined}
      >
        {state.kind === "ready" && <RollupBody rollup={state.data} onOpenSession={onOpenSession} />}
      </AsyncView>
    </div>
  );
}

function partialNote(rollup: AuditRollup): string | undefined {
  const notes = [
    rollup.outcomeCoverage.unknown > 0
      ? `Outcome unknown for ${rollup.outcomeCoverage.unknown} of ${rollup.totals.toolCalls} tool calls: ${rollup.outcomeCoverage.unknownReasons.join(" ")}`
      : undefined,
    rollup.sessionsWithUnknownToolCalls > 0 ? agentHostRollupNotIncluded(rollup.sessionsWithUnknownToolCalls) : undefined,
  ].filter((note): note is string => note !== undefined);
  return notes.length > 0 ? notes.join(" ") : undefined;
}

function RollupBody({ rollup, onOpenSession }: { rollup: AuditRollup; onOpenSession: (id: string) => void }) {
  const failed = failedCountOf(rollup.totals);
  const { byOrigin } = rollup;
  // The rollup's total counts every call; the days only those with a time.
  const untimedCalls = rollup.totals.toolCalls - rollup.daily.reduce((sum, day) => sum + day.toolCalls, 0);
  const untimedText = `${untimedCalls} ${untimedCalls === 1 ? "tool call has" : "tool calls have"} no time, so ${untimedCalls === 1 ? "it is" : "they are"} not on any day above.`;
  const untimedNotes = untimedCalls > 0 ? [{ key: "untimed", header: "Calls with no time", text: untimedText }] : [];
  const worstProgram = [...rollup.byShellProgram].sort((a, b) => b.failed - a.failed)[0];

  return (
    <>
      <div className="stat-tiles">
        <StatTile label="Sessions" value={String(rollup.sessionCount)} />
        <StatTile
          label="Tool calls"
          value={formatCompact(rollup.totals.toolCalls)}
          note={byOrigin ? `incl. ${formatCompact(byOrigin.subagents.toolCalls)} from subagent runs` : undefined}
        />
        <StatTile
          label="Failure rate"
          value={formatFailureRate(rollup.failureRate)}
          note={`${failed} of ${rollup.outcomeCoverage.known} with a known outcome`}
          alert={failed > 0}
        />
        <StatTile
          label="Most failing program"
          value={worstProgram && worstProgram.failed > 0 ? worstProgram.program : "—"}
          note={worstProgram && worstProgram.failed > 0 ? `${worstProgram.failed} of ${worstProgram.calls} calls failed` : undefined}
        />
        {byOrigin && rollup.sessionsWithUnreadSubagentRuns > 0 && (
          <StatTile
            label="Sessions with unread runs"
            value={`${rollup.sessionsWithUnreadSubagentRuns} of ${rollup.sessionCount}`}
            note="their main-agent calls are counted"
          />
        )}
      </div>

      {byOrigin && rollup.sessionsWithUnreadSubagentRuns > 0 && (
        <p className="audit-unread-note" role="note" style={{ margin: 0, fontSize: 13 }}>
          <strong>
            {rollup.sessionsWithUnreadSubagentRuns === 1
              ? "1 session has subagent runs the analyzer could not read."
              : `${rollup.sessionsWithUnreadSubagentRuns} sessions have subagent runs the analyzer could not read.`}
          </strong>{" "}
          Their subagent calls are unknown, not 0. Open a session to see each run&apos;s reason.
        </p>
      )}

      {byOrigin && (
        <Blueprint className="audit-section">
          <div className="card-kicker">Calls by agent</div>
          <HorizontalBars
            model={valueBarsModel({
              title: "Calls by agent",
              series: PROGRAM_SERIES,
              rows: [
                {
                  key: "main",
                  label: "Main agent",
                  values: { succeeded: byOrigin.main.succeeded, failed: failedCountOf(byOrigin.main) },
                },
                {
                  key: "subagents",
                  label: "Subagent runs",
                  values: { succeeded: byOrigin.subagents.succeeded, failed: failedCountOf(byOrigin.subagents) },
                },
              ],
            })}
            series={PROGRAM_SERIES}
            format={String}
            emptyText="No calls."
          />
        </Blueprint>
      )}

      <Blueprint className="audit-section">
        <div className="card-kicker">Tool-call outcomes per day</div>
        <StackedColumns
          model={outcomeColumnsModel({
            title: "Tool-call outcomes per day",
            periodLabel: "Day",
            columns: rollup.daily.map((day) => ({
              key: day.date,
              label: day.date.slice(5),
              counts: { success: day.succeeded, error: day.failed, interrupted: day.interrupted, denied: day.denied, unknown: day.unknown },
            })),
            // Calls with no time cannot sit on a day: they stay off the axis, but are counted.
            notes: untimedNotes,
          })}
          format={String}
          emptyText="No timestamped tool calls in this range."
          note={untimedCalls > 0 && <p className="text-muted audit-untimed-note" style={{ margin: 0, fontSize: 13 }}>{untimedText}</p>}
        />
      </Blueprint>

      <div className="audit-grid-2">
        <Blueprint className="audit-section">
          <div className="card-kicker">Why calls failed</div>
          <HorizontalBars
            model={valueBarsModel({
              title: "Failures by category",
              series: FAILED_SERIES,
              rows: rollup.byFailureCategory.map((row) => ({
                key: row.category,
                label: CATEGORY_LABELS[row.category],
                values: { failed: row.count },
              })),
            })}
            series={FAILED_SERIES}
            format={String}
            emptyText="No failed tool calls."
          />
        </Blueprint>
        <Blueprint className="audit-section">
          <div className="card-kicker">Shell programs</div>
          <HorizontalBars
            model={valueBarsModel({
              title: "Shell calls by program",
              series: PROGRAM_SERIES,
              rows: rollup.byShellProgram.slice(0, 12).map((row) => ({
                key: row.program,
                label: row.program,
                values: { succeeded: row.calls - row.failed, failed: row.failed },
              })),
            })}
            series={PROGRAM_SERIES}
            format={String}
            emptyText="No shell commands."
          />
        </Blueprint>
      </div>

      <Blueprint className="audit-section">
        <div className="card-kicker">Top failing commands</div>
        <div className="table-scroll">
          <table className="table" aria-label="Top failing commands" style={{ fontSize: 13 }}>
            <thead>
              <tr>
                <th>Command</th>
                <th>Why</th>
                <th>Failures</th>
                <th>Sessions</th>
              </tr>
            </thead>
            <tbody>
              {rollup.topFailingCommands.map((row) => (
                <tr key={row.command}>
                  <td className="mono truncate" style={{ maxWidth: 360 }} title={row.command}>
                    {row.command}
                  </td>
                  <td>{row.failureCategory ? CATEGORY_LABELS[row.failureCategory] : "—"}</td>
                  <td>{row.failures}</td>
                  <td>{row.sessions}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rollup.topFailingCommands.length === 0 && (
          <p className="text-muted" style={{ fontSize: 13, margin: 0 }}>No shell command failed.</p>
        )}
      </Blueprint>

      <Blueprint className="audit-section">
        <div className="card-kicker">Sessions</div>
        <div className="table-scroll">
          <table className="table" aria-label="Sessions" style={{ fontSize: 13 }}>
            <thead>
              <tr>
                <th>Session</th>
                <th>Started</th>
                <th>Tool calls</th>
                {byOrigin && <th>Subagent calls</th>}
                <th>Failed</th>
                <th>Failure rate</th>
              </tr>
            </thead>
            <tbody>
              {[...rollup.sessions]
                .sort((a, b) => b.failed - a.failed || (b.startedAt ?? "").localeCompare(a.startedAt ?? ""))
                .map((row) => (
                  <tr key={row.sessionId}>
                    <td className="truncate" style={{ maxWidth: 320 }}>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ padding: 0, fontFamily: "var(--font-body)", fontWeight: 400 }}
                        onClick={() => onOpenSession(row.sessionId)}
                      >
                        {row.title}
                      </button>
                    </td>
                    <td>{row.startedAt ? row.startedAt.slice(0, 16).replace("T", " ") : "—"}</td>
                    <td>{row.toolCalls}</td>
                    {byOrigin && (
                      <td>
                        {row.subagentCalls === undefined ? (
                          <span className="text-muted" title="This session's provider has no subagent runs.">n/a</span>
                        ) : (
                          row.subagentCalls
                        )}
                        {(row.unreadSubagentRuns ?? 0) > 0 && (
                          <div className="text-muted" style={{ fontSize: 12 }}>
                            {row.unreadSubagentRuns} {row.unreadSubagentRuns === 1 ? "run" : "runs"} unread
                          </div>
                        )}
                      </td>
                    )}
                    <td>{row.failed}</td>
                    <td>{formatFailureRate(row.toolCalls - row.unknown > 0 ? row.failed / (row.toolCalls - row.unknown) : null)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Blueprint>
    </>
  );
}
