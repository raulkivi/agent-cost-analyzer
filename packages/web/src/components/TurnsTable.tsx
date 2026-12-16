// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useRef } from "react";
import type { CSSProperties, KeyboardEvent, ReactNode } from "react";
import type { BetweenTurnsSpend, ReplayTurn, SessionReplay, TokenCount, Turn } from "@agent-cost-analyzer/domain";
import { sumTokenCounts } from "@agent-cost-analyzer/domain";
import { isFailedStatus } from "@agent-cost-analyzer/domain";
import { betweenTurnsAmountText } from "@agent-cost-analyzer/ui-kit/lib/between-turns-text";
import { formatAiCredits, formatAiCreditsValue } from "../lib/format-ai-credits.js";
import { TRIGGER_LABELS } from "../lib/trigger-labels.js";
import { aiCreditsToUsd, formatUsd } from "../lib/ai-credits-usd.js";
import { formatSimulatedCost, replayCostTitle } from "../lib/replay-format.js";
import { ALL_TURN_COLUMN_LABELS, ALL_TURN_COLUMNS, columnsApplyingTo, isReplayColumn, type TurnColumnId } from "../lib/turn-columns.js";
import { CacheOutcomeBadge } from "./learn/CacheOutcomeBadge.js";
import { SimulatedBadge } from "./replay/SimulatedBadge.js";
import { isPricedUsage } from "../lib/subagent-priced.js";
import { SubagentMarker } from "./SubagentMarker.js";
import { Tag } from "./ui/Tag.js";

const CUMULATIVE_COST_UNKNOWN_REASON =
  "Cumulative AI Credits is unavailable because at least one earlier turn's cost is unknown.";

function formatTokenCount(tokenCount: TokenCount): string {
  return tokenCount.known ? tokenCount.value.toLocaleString() : "—";
}

// Tool-call count plus a failure badge (Phase 9.10 audit) — icon + number +
// accessible label, so a failed turn stands out without relying on colour.
function ToolCallsCell({ turn }: { turn: Turn }) {
  const failed = turn.toolCalls.filter((call) => call.outcome && isFailedStatus(call.outcome.status)).length;
  const fromRuns = turn.toolCalls.filter((call) => call.origin?.kind === "subagent").length;
  return (
    <span title={fromRuns > 0 ? `incl. ${fromRuns} from subagent runs` : undefined}>
      {turn.toolCalls.length}
      {failed > 0 && (
        <span className="failure-badge" role="img" aria-label={`${failed} of ${turn.toolCalls.length} tool calls failed`}>
          <span aria-hidden="true">✕{failed}</span>
        </span>
      )}
    </span>
  );
}

function formatRoundsCount(roundsCount: number | undefined): string {
  return roundsCount === undefined ? "—" : roundsCount.toLocaleString();
}

// Running total through and including this row — all-or-nothing (an
// earlier turn with unknown cost makes every later row's total unknown too).
function cumulativeCostThrough(turns: Turn[], turnIndex: number): TokenCount {
  return sumTokenCounts(
    turns.slice(0, turnIndex + 1).map((turn) => turn.usage.costAiCredits),
    CUMULATIVE_COST_UNKNOWN_REASON,
  );
}

// Simulated turns carry real prices, so their credits get a USD equivalent
// on hover (1 AI credit = $0.01); measured turns don't.
function CreditsCell({ turn, credits }: { turn: Turn; credits: TokenCount }) {
  const text = formatAiCredits(credits);
  // No AI Credits (Claude Code): an em dash that says why, never 0.
  if (isPricedUsage(turn.usage) && !credits.known) return <span title={credits.reason}>{text}</span>;
  if (!turn.simulation || !credits.known) return <>{text}</>;
  return <span title={`≈ ${formatUsd(aiCreditsToUsd(credits.value))}`}>{text}</span>;
}

interface CellProps {
  turn: Turn;
  turnIndex: number;
  turns: Turn[];
  // This turn in the replay shown (step 14.7), for the simulated columns.
  replayTurn?: ReplayTurn;
}

// A replay always has every turn; this only guards a mismatch.
const NOT_IN_REPLAY_REASON = "This turn isn't in the replay.";

export function notReplayedReason(replayTurn: ReplayTurn | undefined): string {
  return replayTurn?.notReplayedReason ?? NOT_IN_REPLAY_REASON;
}

// The simulated figures, or "not replayed" (never 0) with the reason.
function simulatedValue(replayTurn: ReplayTurn | undefined, value: (simulated: NonNullable<ReplayTurn["simulated"]>) => ReactNode): ReactNode {
  if (!replayTurn?.simulated) {
    return <span className="text-muted" title={notReplayedReason(replayTurn)}>not replayed</span>;
  }
  return value(replayTurn.simulated);
}

export function SimulatedCostValue({ cost }: { cost: NonNullable<ReplayTurn["simulated"]>["cost"] }) {
  return (
    <span title={replayCostTitle(cost)} className={cost.known ? undefined : "text-muted"}>
      {formatSimulatedCost(cost)}
    </span>
  );
}

// Each column's value for a turn; the table and the narrow layout's details
// drawer (TurnMetrics) format it the same way.
const VALUES: Record<TurnColumnId, (props: CellProps) => ReactNode> = {
  // Without AI Credits (Claude Code) the marker sits here: the AI Credits cell has no figure to attach it to.
  turn: ({ turn }) => (
    <>
      {turn.index}
      {isPricedUsage(turn.usage) && <SubagentMarker turn={turn} />}
    </>
  ),
  trigger: ({ turn }) =>
    turn.triggeredEvent ? (
      <Tag variant="outline">{TRIGGER_LABELS[turn.triggeredEvent]}</Tag>
    ) : (
      <span className="text-muted">—</span>
    ),
  cache: ({ turn }) =>
    turn.simulation ? (
      <CacheOutcomeBadge outcome={turn.simulation.cacheOutcome} />
    ) : (
      <span className="text-muted">—</span>
    ),
  rounds: ({ turn }) => formatRoundsCount(turn.usage.roundsCount),
  calls: ({ turn }) => <ToolCallsCell turn={turn} />,
  uncachedInput: ({ turn }) => formatTokenCount(turn.usage.uncachedInput),
  cacheRead: ({ turn }) => formatTokenCount(turn.usage.cacheRead),
  cacheWrite: ({ turn }) => formatTokenCount(turn.usage.cacheWrite),
  tool: ({ turn }) => formatTokenCount(turn.usage.tool),
  vision: ({ turn }) => formatTokenCount(turn.usage.vision),
  reasoning: ({ turn }) => formatTokenCount(turn.usage.reasoning),
  output: ({ turn }) => formatTokenCount(turn.usage.output),
  aiCredits: ({ turn }) => (
    <>
      <CreditsCell turn={turn} credits={turn.usage.costAiCredits} />
      {!isPricedUsage(turn.usage) && <SubagentMarker turn={turn} />}
    </>
  ),
  cumulative: ({ turn, turns, turnIndex }) => (
    <CreditsCell turn={turn} credits={cumulativeCostThrough(turns, turnIndex)} />
  ),
  model: ({ turn }) => turn.usage.model,
  replayCache: ({ replayTurn }) => simulatedValue(replayTurn, (simulated) => <CacheOutcomeBadge outcome={simulated.outcome} showWord />),
  replayCacheRead: ({ replayTurn }) => simulatedValue(replayTurn, (simulated) => simulated.cacheRead.toLocaleString()),
  replayCost: ({ replayTurn }) => simulatedValue(replayTurn, (simulated) => <SimulatedCostValue cost={simulated.cost} />),
};

export function TurnColumnValue({ column, ...props }: CellProps & { column: TurnColumnId }) {
  return <>{VALUES[column](props)}</>;
}

// The table cell's own look, per column.
const CELL_STYLES: Partial<Record<TurnColumnId, { className?: string; style?: CSSProperties }>> = {
  trigger: { className: "truncate", style: { maxWidth: 100 } },
  calls: { style: { whiteSpace: "nowrap" } },
  cumulative: { className: "text-muted" },
  model: { className: "text-muted truncate", style: { fontSize: 12, maxWidth: 110 } },
};

// Under the "Simulated · <model>" group header the simulated columns need
// no "Simulated" of their own.
const GROUPED_LABELS: Partial<Record<TurnColumnId, string>> = { replayCache: "Cache", replayCacheRead: "Cache read", replayCost: "Cost" };
const headerLabel = (id: TurnColumnId, grouped: boolean) => (grouped ? GROUPED_LABELS[id] : undefined) ?? ALL_TURN_COLUMN_LABELS.get(id);

// Below this many columns the table needn't be forced wider than its panel.
const MIN_WIDTH_ALL_COLUMNS = 760;

interface TurnsTableProps {
  turns: Turn[];
  selectedTurnIndex: number;
  onSelectTurn: (turnIndex: number) => void;
  // Enter on a row (§3.5): opens the turn's details where the layout has a
  // drawer for them; without it, Enter only selects.
  onOpenTurn?: (turnIndex: number) => void;
  // Visible columns, in display order (the column chooser, or the narrow
  // layout's priority columns). Omitted, all of them.
  columns?: readonly TurnColumnId[];
  // Phase 14 step 14.7: the session replayed on another model. Its
  // simulated columns follow the measured ones, which stay as they are.
  replay?: SessionReplay;
  // Agent Host: AI Credits the session total holds that no turn does. Shown
  // as the table's footer, never as a turn row.
  betweenTurnsSpend?: BetweenTurnsSpend;
}

// The footer that makes the AI Credits column add up to the session total:
// the amount under AI Credits, the total under Cumulative. A summary row
// (tfoot, row header), not a turn: not selectable and not counted.
function BetweenTurnsFooter({ spend, columns, simulatedCount }: { spend: BetweenTurnsSpend; columns: TurnColumnId[]; simulatedCount: number }) {
  const amount = betweenTurnsAmountText(spend.aiCredits);
  const showsAmount = columns.includes("aiCredits");
  const label = showsAmount ? "Between turns" : `Between turns: ${amount} AI Credits`;
  return (
    <tfoot>
      <tr className="turns-table-between" title={spend.reason}>
        {columns.map((id) => {
          if (id === columns[0]) {
            return (
              <th key={id} scope="row">
                {label}
              </th>
            );
          }
          if (id === "aiCredits") return <td key={id}>{amount}</td>;
          if (id === "cumulative") return <td key={id} title="Session total">{formatAiCreditsValue(spend.sessionTotalAiCredits)}</td>;
          return <td key={id} />;
        })}
        {simulatedCount > 0 && <td colSpan={simulatedCount} />}
      </tr>
    </tfoot>
  );
}

function SimulatedCells({ columns, replayTurn, ...props }: CellProps & { columns: TurnColumnId[] }) {
  if (columns.length === 0) return null;
  if (!replayTurn?.simulated) {
    return (
      <td colSpan={columns.length} className="sim-cell sim-cell--gap">
        <strong>not replayed</strong> <span className="text-muted">{notReplayedReason(replayTurn)}</span>
      </td>
    );
  }
  return (
    <>
      {columns.map((id) => (
        <td key={id} className="sim-cell">
          <TurnColumnValue column={id} replayTurn={replayTurn} {...props} />
        </td>
      ))}
    </>
  );
}

export function TurnsTable({
  turns,
  selectedTurnIndex,
  onSelectTurn,
  onOpenTurn,
  columns: requestedColumns = ALL_TURN_COLUMNS,
  replay,
  betweenTurnsSpend,
}: TurnsTableProps) {
  const simulated = turns.some((turn) => turn.simulation !== undefined);
  const replayed = replay !== undefined;
  const shown = columnsApplyingTo(requestedColumns, simulated, replayed);
  const columns = shown.filter((id) => !isReplayColumn(id));
  const simulatedColumns = shown.filter(isReplayColumn);
  const grouped = simulatedColumns.length > 0;
  const replayTurns = new Map((replay?.turns ?? []).map((replayTurn) => [replayTurn.turnIndex, replayTurn]));
  const rows = useRef<(HTMLTableRowElement | null)[]>([]);
  // Roving tabindex: the table is one Tab stop, entered at the selected row.
  const tabStop = selectedTurnIndex >= 0 && selectedTurnIndex < turns.length ? selectedTurnIndex : 0;

  function moveTo(turnIndex: number): void {
    const target = Math.min(Math.max(turnIndex, 0), turns.length - 1);
    rows.current[target]?.focus();
    onSelectTurn(target);
  }

  function handleKeyDown(event: KeyboardEvent, turnIndex: number): void {
    const targets: Record<string, number> = {
      ArrowDown: turnIndex + 1,
      ArrowUp: turnIndex - 1,
      Home: 0,
      End: turns.length - 1,
    };
    if (event.key in targets) {
      event.preventDefault();
      moveTo(targets[event.key]!);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelectTurn(turnIndex);
      if (event.key === "Enter") onOpenTurn?.(turnIndex);
    }
  }

  return (
    <table
      className="table turns-table"
      style={shown.length === columnsApplyingTo(ALL_TURN_COLUMNS, simulated, replayed).length ? { minWidth: MIN_WIDTH_ALL_COLUMNS } : undefined}
    >
      {grouped && replay && (
        <caption className="sr-only">
          Turns of the session: measured figures from the log and, in the Simulated columns, figures simulated on {replay.model}
        </caption>
      )}
      <thead>
        {grouped && replay && (
          <tr>
            <th scope="colgroup" colSpan={columns.length}>
              Measured
            </th>
            <th scope="colgroup" colSpan={simulatedColumns.length} className="sim-cell sim-group">
              <span className="sim-group-label">
                <SimulatedBadge />{" "}
                <span className="sim-group-model">{replay.model}</span>
              </span>
            </th>
          </tr>
        )}
        <tr>
          {[...columns, ...simulatedColumns].map((id) => (
            <th key={id} scope="col" className={isReplayColumn(id) ? "sim-cell" : undefined}>
              {headerLabel(id, grouped)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {turns.map((turn, turnIndex) => (
          <tr
            key={turn.index}
            ref={(element) => {
              rows.current[turnIndex] = element;
            }}
            aria-selected={turnIndex === selectedTurnIndex}
            tabIndex={turnIndex === tabStop ? 0 : -1}
            style={{ cursor: "pointer" }}
            onClick={() => onSelectTurn(turnIndex)}
            onKeyDown={(event) => handleKeyDown(event, turnIndex)}
          >
            {columns.map((id) => (
              <td key={id} {...CELL_STYLES[id]}>
                <TurnColumnValue column={id} turn={turn} turnIndex={turnIndex} turns={turns} />
              </td>
            ))}
            <SimulatedCells columns={simulatedColumns} turn={turn} turnIndex={turnIndex} turns={turns} replayTurn={replayTurns.get(turn.index)} />
          </tr>
        ))}
      </tbody>
      {betweenTurnsSpend && <BetweenTurnsFooter spend={betweenTurnsSpend} columns={columns} simulatedCount={simulatedColumns.length} />}
    </table>
  );
}
