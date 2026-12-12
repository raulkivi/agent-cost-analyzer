// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useId, useRef } from "react";
import type { ReactNode } from "react";
import { useEscapeKey, useFocusReturn } from "../../lib/focus.js";

interface DrawerProps {
  title: string;
  onClose: () => void;
  // "side": over the right edge (the medium layout's right column);
  // "inline": a section below the table (the narrow layout, mock-up 4).
  placement?: "side" | "inline";
  // Buttons for a change that is not applied instantly. Side placement only.
  foot?: ReactNode;
  children: ReactNode;
}

// A non-modal drawer (§3.5 Layout): a region named by its heading. It takes
// focus (its Close button) when it opens and gives it back on close; Escape
// closes it; Tab moves on past it, never trapped. The page behind stays
// usable, so the turn view can be stepped through with the details open. The
// side placement takes the Ledger v2 Drawer look (head, scrolling body,
// optional foot) but deliberately not its modal rule (owner decision 2026-12-12).
export function Drawer({ title, onClose, placement = "side", foot, children }: DrawerProps) {
  const titleId = useId();
  const closeButton = useRef<HTMLButtonElement>(null);
  useFocusReturn(closeButton);
  useEscapeKey(onClose);

  const head = (
    <div className="drawer-head">
      <h2 id={titleId} className="drawer-title">
        {title}
      </h2>
      <button ref={closeButton} type="button" className="btn btn-ghost" aria-label="Close details" onClick={onClose}>
        <span aria-hidden="true">✕</span>
      </button>
    </div>
  );

  if (placement === "inline") {
    return (
      <section className="drawer drawer--inline" role="region" aria-labelledby={titleId}>
        {head}
        {children}
      </section>
    );
  }
  return (
    <section className="drawer drawer--side" role="region" aria-labelledby={titleId}>
      {head}
      <div className="drawer-body">{children}</div>
      {foot && <div className="drawer-foot">{foot}</div>}
    </section>
  );
}
