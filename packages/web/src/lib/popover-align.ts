// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
export interface PopoverFit {
  buttonRight: number;
  panelWidth: number;
}

// Which button edge a panel under it lines up with so it stays on screen:
// the right edge (panel extends left) when that fits, else the left edge.
// When neither fits the left edge is kept and the CSS width cap applies.
export function popoverAlignment({ buttonRight, panelWidth }: PopoverFit): "left" | "right" {
  return buttonRight - panelWidth >= 0 ? "right" : "left";
}
