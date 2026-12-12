// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { memo, useId, useMemo, useRef } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import { useContainerWidth } from "../lib/use-container-width.js";
import {
  scrubberCostText,
  scrubberStrip,
  scrubberStripWidth,
  scrubberValueText,
  turnAtOffset,
  turnForKey,
  type ScrubberSeries,
  type StripColumn,
} from "../lib/scrubber-model.js";
import { Blueprint } from "./ui/Blueprint.js";

// The strip's height in pixels: the size-scrubber token (32px), which the
// track's CSS height reads; scrubber-css.contract.test.ts keeps them equal.
export const SCRUBBER_STRIP_HEIGHT = 32;

interface TimelineScrubberProps {
  // Each turn's cost on the session's one basis (scrubberSeries).
  series: ScrubberSeries;
  selectedTurnIndex: number;
  onSelectTurn: (turnIndex: number) => void;
  // The strip's width in pixels; measured when omitted (tests pass one, as
  // jsdom has no ResizeObserver).
  stripWidth?: number;
}

function columnClass(column: StripColumn): string {
  return ["scrubber-turn", column.kind === "unknown" ? "is-unknown" : "", column.compaction ? "is-compaction" : ""].filter(Boolean).join(" ");
}

// Plain spans without listeners or tab stops: a 5,000-turn session draws at
// most one column a pixel, and the track holds the pointer handlers.
// Memoized so moving the selection redraws only the current-turn mark.
const Columns = memo(function Columns({ columns, current }: { columns: StripColumn[]; current: number }) {
  return (
    <>
      {columns.map((column, index) => (
        <span
          key={column.first}
          className={columnClass(column)}
          data-first={column.first}
          aria-current={index === current ? "true" : undefined}
          style={{ height: `${column.height}px` }}
          title={column.title}
        />
      ))}
    </>
  );
});

export function TimelineScrubber({ series, selectedTurnIndex, onSelectTurn, stripWidth }: TimelineScrubberProps) {
  const labelId = useId();
  const [trackRef, measured] = useContainerWidth<HTMLDivElement>();
  const width = scrubberStripWidth(stripWidth ?? measured);
  const strip = useMemo(() => scrubberStrip(series, width, SCRUBBER_STRIP_HEIGHT), [series, width]);
  const count = series.turns.length;
  const turn = Math.min(Math.max(selectedTurnIndex, 0), Math.max(count - 1, 0));

  const select = (next: number | null) => {
    if (next !== null && next !== turn) onSelectTurn(next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = turnForKey(event.key, turn, count);
    if (next === null) return;
    event.preventDefault();
    select(next);
  };

  // A press selects the column under the pointer (or, between columns and
  // above a short one, the column at that x); dragging keeps selecting, as
  // the range input it replaces did.
  const dragging = useRef(false);
  const selectAt = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    select(turnAtOffset(event.clientX - box.left, box.width, strip.columns.length, strip.turnsPerColumn, count));
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    dragging.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const first = (event.target as HTMLElement).dataset.first;
    if (first !== undefined) select(Number(first));
    else selectAt(event);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging.current && (event.buttons & 1) === 1) selectAt(event);
  };
  const endDrag = () => {
    dragging.current = false;
  };

  if (count === 0) {
    return (
      <Blueprint className="scrubber">
        <div className="scrubber-head">
          <span className="scrubber-kicker">Timeline</span>
          <span>No turns</span>
        </div>
      </Blueprint>
    );
  }

  const head = `Turn ${turn + 1} of ${count} · ${scrubberCostText(series.turns[turn]!.cost, series)}`;
  return (
    <Blueprint className="scrubber">
      <div className="scrubber-head">
        <span id={labelId} className="scrubber-kicker">
          Timeline
        </span>
        <span className="scrubber-position">{head}</span>
      </div>
      <div
        ref={trackRef}
        className={strip.gap === 0 ? "scrubber-track scrubber-track--tight" : "scrubber-track"}
        role="slider"
        tabIndex={0}
        aria-labelledby={labelId}
        aria-orientation="horizontal"
        aria-valuemin={1}
        aria-valuemax={count}
        aria-valuenow={turn + 1}
        aria-valuetext={scrubberValueText(series, turn)}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <Columns columns={strip.columns} current={Math.floor(turn / strip.turnsPerColumn)} />
      </div>
      <div className="scrubber-nav">
        <button type="button" className="btn btn-sm" disabled={turn <= 0} onClick={() => select(turn - 1)}>
          Previous
        </button>
        <button type="button" className="btn btn-sm" disabled={turn >= count - 1} onClick={() => select(turn + 1)}>
          Next
        </button>
        <span className="scrubber-hint">← → move · Home/End jump</span>
      </div>
    </Blueprint>
  );
}
