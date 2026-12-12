// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useRef, useState, type FocusEvent, type KeyboardEvent } from "react";

export interface TabOption<T extends string> {
  value: T;
  label: string;
  // Shown after the label in tabular figures.
  count?: number;
}

export interface TabsProps<T extends string> {
  // Prefix of the tab and panel ids; callers take it from useId so two panes on a page never clash.
  idBase: string;
  // The tablist's accessible name.
  label: string;
  tabs: readonly TabOption<T>[];
  value: T;
  onChange(value: T): void;
  className?: string;
  // "automatic" (default) selects as arrow keys move focus: for panels that only
  // swap local content. "manual" moves focus only and Enter or Space selects:
  // for tabs that navigate or load data, so a keyboard sweep costs nothing.
  activation?: "automatic" | "manual";
}

export const tabId = (idBase: string, value: string): string => `${idBase}-tab-${value}`;
export const tabPanelId = (idBase: string): string => `${idBase}-panel`;

// The panel's attributes. One panel serves every tab (the content below the row
// swaps), so the wrapper the caller already has takes them and is not remounted.
export function tabPanelProps(idBase: string, selected: string): { id: string; role: "tabpanel"; "aria-labelledby": string } {
  return { id: tabPanelId(idBase), role: "tabpanel", "aria-labelledby": tabId(idBase, selected) };
}

// The index a key moves to, wrapping at both ends; undefined for other keys.
export function targetIndex(key: string, index: number, length: number): number | undefined {
  if (key === "ArrowRight") return (index + 1) % length;
  if (key === "ArrowLeft") return (index - 1 + length) % length;
  if (key === "Home") return 0;
  if (key === "End") return length - 1;
  return undefined;
}

// A tab the roving focus left the selection behind on, valid while that selection holds.
interface RovingFocus<T extends string> {
  tab: T;
  selected: T;
}

// WAI-ARIA tabs. The tab stop follows focus in manual mode (arrow keys move it
// without selecting) and returns to the selected tab once focus leaves the row
// or the selection changes.
export function Tabs<T extends string>({ idBase, label, tabs, value, onChange, className, activation = "automatic" }: TabsProps<T>) {
  const buttons = useRef(new Map<T, HTMLButtonElement>());
  const [roving, setRoving] = useState<RovingFocus<T> | null>(null);
  const tabStop = roving && roving.selected === value ? roving.tab : value;

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    const target = targetIndex(event.key, index, tabs.length);
    const next = target === undefined ? undefined : tabs[target];
    if (!next) return;
    event.preventDefault();
    if (activation === "automatic") onChange(next.value);
    else setRoving({ tab: next.value, selected: value });
    buttons.current.get(next.value)?.focus();
  }

  function onBlur(event: FocusEvent<HTMLDivElement>): void {
    if (!event.currentTarget.contains(event.relatedTarget)) setRoving(null);
  }

  return (
    <div role="tablist" aria-label={label} className={className ? `tabs ${className}` : "tabs"} onBlur={onBlur}>
      {tabs.map((tab, index) => (
        <button
          key={tab.value}
          ref={(element) => {
            if (element) buttons.current.set(tab.value, element);
            else buttons.current.delete(tab.value);
          }}
          type="button"
          role="tab"
          id={tabId(idBase, tab.value)}
          className="tab"
          aria-selected={tab.value === value}
          aria-controls={tabPanelId(idBase)}
          tabIndex={tab.value === tabStop ? 0 : -1}
          onClick={() => onChange(tab.value)}
          onKeyDown={(event) => onKeyDown(event, index)}
        >
          {tab.label}
          {tab.count !== undefined && <span className="tab-count">{tab.count}</span>}
        </button>
      ))}
    </div>
  );
}
