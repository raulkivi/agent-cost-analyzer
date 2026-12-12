// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { DensityPreference } from "../lib/density.js";
import { popoverAlignment } from "../lib/popover-align.js";
import type { ThemePreference } from "../lib/theme-mode.js";
import { ColorModeSwitch } from "./ColorModeSwitch.js";
import { DensitySwitch } from "./DensitySwitch.js";

// Each setting is optional and independent: a host offers the panel with
// whichever of them it supports.
interface DisplayMenuProps {
  colorMode?: { preference: ThemePreference; onChange: (preference: ThemePreference) => void };
  density?: { preference: DensityPreference; onChange: (preference: DensityPreference) => void };
  // The muted last line, e.g. "Server: ok · v1.0.0"; omitted, no line.
  serverLine?: string;
}

// The header's one "Display" button: the header has no room for the display
// settings, so they sit in a disclosure under it. Choosing a value keeps the
// panel open, so a theme and a density can be tried in turn. Like the column
// chooser: Escape closes it, back on its button, and a press outside closes it
// without moving the focus.
export function DisplayMenu({ colorMode, density, serverLine }: DisplayMenuProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const panel = useRef<HTMLDivElement>(null);
  // The header wraps, so the button may sit at either edge: the panel lines
  // up with the edge that keeps it on screen, re-chosen when the window resizes.
  const [align, setAlign] = useState<"left" | "right">("right");

  useLayoutEffect(() => {
    if (!open) return;
    function place(): void {
      if (!button.current || !panel.current) return;
      const { right } = button.current.getBoundingClientRect();
      setAlign(popoverAlignment({ buttonRight: right, panelWidth: panel.current.offsetWidth }));
    }
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function closeOnOutsidePointer(event: PointerEvent): void {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [open]);

  function handleKeyDown(event: KeyboardEvent): void {
    if (open && event.key === "Escape") {
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    }
  }

  return (
    <div ref={root} className="display-menu" onKeyDown={handleKeyDown}>
      <button
        ref={button}
        type="button"
        className="btn btn-secondary"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        Display
      </button>
      {open && (
        <div ref={panel} id={panelId} className={`display-menu-panel display-menu-panel--${align}`}>
          {colorMode && <ColorModeSwitch {...colorMode} />}
          {density && (
            <div className="display-menu-field">
              <span className="display-menu-label">Density</span>
              <DensitySwitch {...density} />
            </div>
          )}
          {serverLine && <p className="display-menu-server">{serverLine}</p>}
        </div>
      )}
    </div>
  );
}
