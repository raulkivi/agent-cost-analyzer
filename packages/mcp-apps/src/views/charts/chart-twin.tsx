// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { toTable, type ChartModel, type ChartTable, type ValueFormatter } from "@agent-cost-analyzer/charts-core";
import { useId, useState, type ReactNode } from "react";

// The text twin of a chart ("View as table", charts-core.md §4): the core's
// table of the model the chart draws, painted with the views' own table
// classes. A chart's title is the table's caption, so the view only has to
// place the toggle where it wants it.

export interface TableToggle {
  // The button; the view puts it in its section head or above the chart.
  readonly button: ReactNode;
  // The table, once the button opens it.
  readonly panel: ReactNode;
}

export function useTableToggle(table: ChartTable, className?: string): TableToggle {
  const [open, setOpen] = useState(false);
  const tableId = useId();
  return {
    button: (
      <button type="button" className={className === undefined ? "view-link" : `view-link ${className}`} aria-expanded={open} aria-controls={tableId} onClick={() => setOpen((current) => !current)}>
        {open ? "Hide table" : "View as table"}
      </button>
    ),
    panel: <div id={tableId}>{open && <CoreTable table={table} />}</div>,
  };
}

// A chart with its toggle on a row of its own above it, for views that have no section head to hold it.
export function TwinChart({ model, format, children }: { model: ChartModel; format: ValueFormatter; children: ReactNode }) {
  const { button, panel } = useTableToggle(toTable(model, format));
  return (
    <div className="view-twin">
      <div className="view-twin-tools">{button}</div>
      {children}
      {panel}
    </div>
  );
}

export function CoreTable({ table }: { table: ChartTable }) {
  const { caption, rowHeader, columns, rows, footer, annotations } = table;
  return (
    <div className="view-scroll" tabIndex={0} role="region" aria-label={`${caption}, scrollable`}>
      <table className="view-table">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className="view-left">
              {rowHeader}
            </th>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row" className="view-left">
                {row.header}
              </th>
              {row.cells.map((cell, index) => (
                <td key={columns[index]} className={cell.state === "unknown" ? "view-unknown" : cell.state === "note" ? "view-left view-cell-text" : undefined}>
                  {cell.text}
                </td>
              ))}
            </tr>
          ))}
          {annotations.map((note) => (
            <tr key={note.key}>
              <th scope="row" className="view-left">
                {note.header}
              </th>
              <td className="view-left view-cell-text" colSpan={Math.max(1, columns.length)}>
                {note.text}
              </td>
            </tr>
          ))}
        </tbody>
        {footer !== undefined && (
          <tfoot>
            <tr>
              <th scope="row" className="view-left">
                {footer.header}
              </th>
              {footer.cells.map((cell, index) => (
                <td key={columns[index]} className={cell.state === "unknown" ? "view-unknown" : undefined}>
                  {cell.text}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
