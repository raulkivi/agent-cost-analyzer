// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useId, useState, type KeyboardEvent, type MouseEvent } from "react";
import type { FieldValue, ValueState } from "../../lib/associative/data-model.js";

const SEARCH_THRESHOLD = 8;

// The spec's marks: only these two states get a shape; the other rows keep an
// empty slot of the same width so labels line up.
const MARK_CLASS: Partial<Record<ValueState, string>> = {
  selected: " listbox-mark--filled",
  alternative: " listbox-mark--hollow",
};

const STATE_TITLES: Record<ValueState, string> = {
  selected: "Selected",
  possible: "Associated with the current selections",
  alternative: "Not selected, but would be possible if this field's selection changed",
  excluded: "Excluded by the current selections",
};

interface ListBoxProps {
  label: string;
  values: FieldValue[];
  // additive = Ctrl/⌘ held: toggle this value instead of selecting only it.
  onSelect: (value: string, additive: boolean) => void;
  onClear: () => void;
}

// A QlikView list box (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/insights-dashboard.md §2): every value of
// one field, coloured by its associative state. Colour is never the only
// cue: a filled (selected) or hollow (alternative) square mark, a struck-through
// label (excluded), aria-selected, a title, and a described-by state text that
// does not depend on hovering.
export function ListBox({ label, values, onSelect, onClear }: ListBoxProps) {
  const [query, setQuery] = useState("");
  const idPrefix = useId();
  const hasSelection = values.some((value) => value.state === "selected");
  const needle = query.trim().toLowerCase();
  const shown = needle ? values.filter((value) => value.label.toLowerCase().includes(needle)) : values;

  function select(value: string) {
    return (event: MouseEvent | KeyboardEvent) => onSelect(value, event.ctrlKey || event.metaKey);
  }

  return (
    <section className="listbox">
      <header className="listbox-header">
        <span className="listbox-title">{label}</span>
        {hasSelection && (
          <button type="button" className="btn btn-ghost listbox-clear" aria-label={`Clear ${label} selection`} onClick={onClear}>
            ✕
          </button>
        )}
      </header>
      {values.length > SEARCH_THRESHOLD && (
        <input
          type="search"
          className="input listbox-search"
          aria-label={`Search ${label}`}
          placeholder="Search…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      )}
      <ul className="listbox-values" role="listbox" aria-label={label} aria-multiselectable="true">
        {shown.map((value) => (
          <li
            key={value.value}
            role="option"
            tabIndex={0}
            aria-selected={value.state === "selected"}
            aria-describedby={`${idPrefix}-${value.state}`}
            data-state={value.state}
            title={`${value.label} — ${STATE_TITLES[value.state]}`}
            className={`listbox-value listbox-value--${value.state}`}
            onClick={select(value.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                select(value.value)(event);
              }
            }}
          >
            <span className={`listbox-mark${MARK_CLASS[value.state] ?? ""}`} aria-hidden="true" />
            <span className="listbox-label truncate">{value.label}</span>
            {value.count > 0 && <span className="listbox-count">{value.count}</span>}
          </li>
        ))}
      </ul>
      {/* One description per state, outside the rows so their text content stays the label and count. */}
      <div hidden>
        {(Object.keys(STATE_TITLES) as ValueState[]).map((state) => (
          <span key={state} id={`${idPrefix}-${state}`}>
            {STATE_TITLES[state]}
          </span>
        ))}
      </div>
      {values.length === 0 && <p className="text-muted listbox-empty">No values</p>}
    </section>
  );
}
