// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readableTextOn } from "../lib/contrast.js";
import { promptColor } from "../lib/prompt-categories.js";
import type { PromptCategoryId } from "../lib/prompt-categories.js";
import { readPromptColorVars } from "../lib/prompt-color-vars.js";
import type { CompositionEntry } from "../lib/prompt-composition.js";

interface CompositionBarProps {
  entries: readonly CompositionEntry[];
  selected: PromptCategoryId | null;
  onSelect: (category: PromptCategoryId | null) => void;
}

// The system prompt by category: a stacked bar and a chip per category.
// Selecting a segment or chip filters the inspector to that category;
// selecting it again, or "All parts", clears the filter. Neither relies on
// color alone: each carries the category's name and share as text.
export function CompositionBar({ entries, selected, onSelect }: CompositionBarProps) {
  const toggle = (id: PromptCategoryId) => onSelect(selected === id ? null : id);
  // Read per render: the label color follows the page's color mode.
  const vars = readPromptColorVars(document.documentElement);
  const sized = entries.length > 0 && entries.every((entry) => entry.tokens !== null);

  return (
    <section className="composition" aria-label="Composition by size">
      <div className="composition-head">
        <span className="card-kicker">Composition by size</span>
        <span className="text-muted composition-note">
          Token counts are estimates from text length. Select a category to filter.
        </span>
      </div>
      {sized ? (
        <div className="composition-bar" role="group" aria-label="Composition by category">
          {entries.map((entry) => {
            const fill = promptColor(entry.id);
            const dimmed = selected !== null && selected !== entry.id;
            return (
              <button
                key={entry.id}
                type="button"
                className={dimmed ? "composition-seg is-dimmed" : "composition-seg"}
                aria-label={entry.description}
                aria-pressed={selected === entry.id}
                style={{ flex: `${entry.tokens} 1 0px`, background: fill, color: readableTextOn(fill, { vars }) }}
                onClick={() => toggle(entry.id)}
              >
                <span className="composition-seg-label">{entry.shareText}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="text-muted composition-note">Sizes unknown for this prompt.</p>
      )}
      <div className="composition-chips" role="group" aria-label="Filter by category">
        <button
          type="button"
          className="composition-chip"
          aria-pressed={selected === null}
          onClick={() => onSelect(null)}
        >
          All parts
        </button>
        {entries.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className="composition-chip"
            aria-label={entry.description}
            aria-pressed={selected === entry.id}
            onClick={() => toggle(entry.id)}
          >
            <span className="composition-swatch" aria-hidden="true" style={{ background: promptColor(entry.id) }} />
            {entry.label}
            <span className="composition-chip-num">
              {entry.tokens === null ? "unknown" : `${entry.tokensText} · ${entry.shareText}`}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
