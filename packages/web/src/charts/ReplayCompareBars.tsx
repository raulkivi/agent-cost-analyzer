// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { CSSProperties } from "react";
import { barsSummary, layoutBars, toTable, UNKNOWN_TEXT, type BarsFrame, type BarsModel, type ValueFormatter } from "@agent-cost-analyzer/charts-core";
import type { Currency } from "@agent-cost-analyzer/domain";
import { replayBarsModel } from "../lib/replay-bars-model.js";
import { useContainerWidth } from "../lib/use-container-width.js";
import { chartTableProps } from "./chart-table-props.js";
import { ViewAsTable } from "./ViewAsTable.js";

export interface ReplayCompareBar {
  key: string;
  // The model id, as the table beside the chart writes it.
  label: string;
  // "Measured model", or the vendor's channel.
  sublabel: string;
  // null when unknown: written "unknown", never drawn as a 0-length bar.
  value: number | null;
  isMeasuredModel: boolean;
  // Said after "unknown" (why there is no total).
  unknownReason?: string;
}

export interface ReplayCompareBarsProps {
  ariaLabel: string;
  // The currency the totals are in: it names the scale's unit.
  unit: Currency;
  bars: ReplayCompareBar[];
  // The session's measured total: the dashed reference line.
  measured: number | null;
  // How a value reads in the unit shown, e.g. "$4.82" or "9.65".
  format(value: number): string;
}

// The frame the bars are laid out in: percent units across the track (the
// bars are HTML), 40-high rows with 18-high bars, and the shared round ticks
// at about five steps. Scale and missing-data rules come from the core.
export function replayBarsFrame(tickCount = 5): BarsFrame {
  return { width: 100, rowHeight: 40, barHeight: 18, axis: "nice", tickCount, gapWidth: 6 };
}

// The labels need about this much room each ("$10.00" in 10px type).
const TICK_ROOM = 44;
// The plot is the chart's width less the label column (38%), the column gap
// and the room kept for the value label past the longest bar.
const PLOT_SHARE = 0.62;
const PLOT_FIXED = 80;

// Five ticks as the core's spec aims at, or fewer when the plot is too narrow
// for their labels. Until the width is known (and where there is no
// ResizeObserver) it asks for five.
export function replayTickCount(width: number | undefined): number {
  if (width === undefined) return 5;
  return Math.max(2, Math.min(5, Math.floor((width * PLOT_SHARE - PLOT_FIXED) / TICK_ROOM)));
}

const ROW_HEIGHT = 40;
// Room past the longest bar for its value label.
const LABEL_ROOM = "4.5rem";
const SERIES = "var(--color-series-1)";

// The own model: hatched in the series hue and outlined in the text color,
// so it reads apart from the others without color (and in High Contrast,
// where the outline carries it).
const OWN_BAR: CSSProperties = {
  backgroundImage: `repeating-linear-gradient(45deg, ${SERIES} 0 2px, transparent 2px 6px)`,
  border: "2px solid var(--color-text)",
};
// Every other model: the one hue, with an outline of the same hue so the
// bar survives a theme that flattens fills.
const OTHER_BAR: CSSProperties = { background: SERIES, border: `1px solid ${SERIES}` };
// An unknown total: a dashed box at the row's start, beside the word.
const GAP_BOX: CSSProperties = { boxSizing: "border-box", border: "1px dashed var(--color-text-muted)" };

// A percent of the track, without the noise of binary arithmetic.
const percent = (value: number): string => `${Number(value.toFixed(2))}%`;
const box = (rect: { x: number; y: number; width: number; height: number }): string => `${rect.x} ${rect.y} ${rect.width} ${rect.height}`;

function Swatch({ style }: { style: CSSProperties }) {
  return <span aria-hidden="true" style={{ display: "inline-block", width: 18, height: 12, boxSizing: "border-box", ...style }} />;
}

// What a sighted reader sees: every total, the measured one and the own model.
function describe(model: BarsModel, measured: number | undefined, format: ValueFormatter): string {
  const each = model.rows.map((row) => `${row.label} ${row.datum.kind === "unknown" ? UNKNOWN_TEXT : format(row.datum.value)}`);
  return `${model.title}, measured ${measured === undefined ? UNKNOWN_TEXT : format(measured)}: ${each.join(", ")}.`;
}

// How a row looks beyond its figure: the plain label, the channel under it and
// whether it is the session's own model. The model has the figures.
export interface ReplayRowDetail {
  label: string;
  sublabel: string;
  isMeasuredModel: boolean;
}

// Phase 14 step 14.7 (mock-up board 3): the session's simulated total on
// each model as horizontal bars in one hue, with the measured total as a
// dashed reference line and the value written at each bar's end.
export function ReplayCompareBars({ ariaLabel, unit, bars, measured, format }: ReplayCompareBarsProps) {
  const model = replayBarsModel({ title: ariaLabel, unit, bars, measured });
  const details = Object.fromEntries(bars.map((bar) => [bar.key, { label: bar.label, sublabel: bar.sublabel, isMeasuredModel: bar.isMeasuredModel }]));
  return <ReplayBarsChart model={model} format={format} details={details} />;
}

// HTML, not SVG, so long model ids truncate rather than collide at a compact
// width. A thin renderer: the layout (scale, ticks, gaps) and the table come
// from the chart core.
export function ReplayBarsChart({ model, format, details = {} }: { model: BarsModel; format: ValueFormatter; details?: Readonly<Record<string, ReplayRowDetail>> }) {
  const [measure, width] = useContainerWidth<HTMLDivElement>();
  const layout = layoutBars(model, replayBarsFrame(replayTickCount(width)));
  const reference = layout.referenceLines[0];
  const measuredText = reference === undefined ? undefined : `Measured ${format(reference.value)}`;
  const { unknownCount } = barsSummary(model);

  const legend = (
    <ul className="chart-legend" aria-label="Legend">
      <li>
        <Swatch style={OTHER_BAR} />
        Other model
      </li>
      <li>
        <Swatch style={OWN_BAR} />
        Session's own model (hatched, outlined)
      </li>
      {measuredText && (
        <li>
          <span aria-hidden="true" style={{ display: "inline-block", width: 0, height: 12, borderLeft: "1.5px dashed var(--color-text)", margin: "0 8px" }} />
          {measuredText}
        </li>
      )}
    </ul>
  );

  const plot: CSSProperties = { position: "relative", marginRight: LABEL_ROOM };

  return (
    <ViewAsTable table={chartTableProps(toTable(model, format))} legend={legend}>
      <div
        role="img"
        ref={measure}
        data-chart={model.kind}
        aria-label={describe(model, reference?.value, format)}
        {...(unknownCount === 0 ? {} : { "aria-description": `${unknownCount} ${unknownCount === 1 ? "model" : "models"} ${UNKNOWN_TEXT}` })}
        style={{ display: "grid", gridTemplateColumns: "minmax(5rem, 38%) minmax(0, 1fr)", columnGap: "var(--space-2)", fontSize: 12 }}
      >
        {/* The reference line's label, above the plot. */}
        <span />
        <div style={{ ...plot, height: 18 }}>
          {reference !== undefined && (
            <span style={{ position: "absolute", left: percent(reference.x), transform: "translateX(-50%)", whiteSpace: "nowrap", color: "var(--color-text)" }}>{measuredText}</span>
          )}
        </div>

        <div>
          {model.rows.map((row) => {
            const detail = details[row.key];
            const label = detail?.label ?? row.label;
            return (
              <div key={row.key} style={{ height: ROW_HEIGHT, display: "flex", flexDirection: "column", justifyContent: "center", minWidth: 0 }}>
                <span className="truncate" title={label} style={{ color: "var(--color-text)" }}>
                  {label}
                </span>
                <span className="truncate text-muted" style={{ fontSize: 11 }}>
                  {detail?.sublabel ?? ""}
                </span>
              </div>
            );
          })}
        </div>

        <div style={plot}>
          {layout.ticks.map((tick) => (
            <span
              key={tick.value}
              aria-hidden="true"
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: percent(tick.x),
                borderLeft: tick.value === 0 ? "1.5px solid var(--color-text)" : "1px solid var(--color-border-hairline)",
              }}
            />
          ))}
          {reference !== undefined && (
            <span
              data-reference={reference.key}
              aria-hidden="true"
              style={{ position: "absolute", top: 0, bottom: 0, left: percent(reference.x), borderLeft: "1.5px dashed var(--color-text)", zIndex: 1 }}
            />
          )}
          {layout.slots.map((slot) => {
            const detail = details[slot.key];
            return (
              <div key={slot.key} data-row={slot.key} style={{ position: "relative", height: ROW_HEIGHT }}>
                {slot.kind === "unknown" ? (
                  <span data-unknown="" data-box={box(slot.gap)} style={{ position: "absolute", inset: 0 }}>
                    <span data-gap="" aria-hidden="true" style={{ position: "absolute", left: 0, top: slot.gap.y - slot.band.y, width: percent(slot.gap.width), height: slot.gap.height, ...GAP_BOX }} />
                    <span style={{ position: "absolute", left: `calc(${percent(slot.gap.width)} + 6px)`, top: "50%", transform: "translateY(-50%)", whiteSpace: "nowrap" }}>
                      <em>{UNKNOWN_TEXT}</em>
                      {slot.reason !== "" && <span className="text-muted"> {slot.reason}</span>}
                    </span>
                  </span>
                ) : (
                  <>
                    <span
                      data-bar={slot.key}
                      data-measured-model={String(detail?.isMeasuredModel === true)}
                      style={{
                        position: "absolute",
                        left: 0,
                        top: slot.bar.y - slot.band.y,
                        height: slot.bar.height,
                        boxSizing: "border-box",
                        ...(detail?.isMeasuredModel === true ? OWN_BAR : OTHER_BAR),
                        width: percent(slot.bar.width),
                      }}
                    />
                    {slot.kind === "partial" && (
                      <span data-partial={slot.key} aria-hidden="true" className="hbar-remainder" style={{ position: "absolute", left: percent(slot.remainder.x), top: slot.remainder.y - slot.band.y, width: percent(slot.remainder.width), height: slot.remainder.height }} />
                    )}
                    <span
                      data-number=""
                      style={{
                        position: "absolute",
                        left: `calc(${percent(slot.kind === "partial" ? slot.remainder.x + slot.remainder.width : slot.bar.x + slot.bar.width)} + 6px)`,
                        top: "50%",
                        transform: "translateY(-50%)",
                        whiteSpace: "nowrap",
                        fontWeight: 600,
                        fontVariantNumeric: "tabular-nums",
                        color: "var(--color-text)",
                      }}
                    >
                      {format(slot.value)}
                    </span>
                  </>
                )}
              </div>
            );
          })}
        </div>

        <span />
        <div aria-hidden="true" style={{ ...plot, height: 16 }}>
          {layout.ticks.map((tick) => (
            <span
              key={tick.value}
              data-tick=""
              data-number=""
              className="chart-axis-text"
              style={{ position: "absolute", left: percent(tick.x), transform: "translateX(-50%)", color: "var(--color-text-muted)", fontSize: 10 }}
            >
              {format(tick.value)}
            </span>
          ))}
        </div>
      </div>
    </ViewAsTable>
  );
}
