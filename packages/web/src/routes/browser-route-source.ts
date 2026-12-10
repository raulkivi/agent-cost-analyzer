// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { RouteSource } from "./route-source.js";

// The slice of `window` this needs.
export interface BrowserWindow {
  location: { hash: string };
  history: Pick<History, "pushState" | "replaceState" | "back">;
  addEventListener(type: "hashchange" | "popstate", listener: () => void): void;
  removeEventListener(type: "hashchange" | "popstate", listener: () => void): void;
}

// The route over the address bar's hash and the session history. pushState
// and replaceState fire no event, so this tells its listeners itself. Back,
// Forward and a hand-edited hash arrive as popstate, hashchange or both, so a
// listener hears once per change of the hash.
export function browserRouteSource(win: BrowserWindow): RouteSource {
  const listeners = new Set<() => void>();
  let lastSeen = win.location.hash;

  function notifyIfChanged(): void {
    const now = win.location.hash;
    if (now === lastSeen) return;
    lastSeen = now;
    for (const listener of [...listeners]) listener();
  }

  return {
    current: () => win.location.hash,
    push(hash) {
      win.history.pushState(null, "", hash);
      notifyIfChanged();
    },
    replace(hash) {
      win.history.replaceState(null, "", hash);
      notifyIfChanged();
    },
    back: () => win.history.back(),
    subscribe(listener) {
      if (listeners.size === 0) {
        lastSeen = win.location.hash;
        win.addEventListener("hashchange", notifyIfChanged);
        win.addEventListener("popstate", notifyIfChanged);
      }
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        win.removeEventListener("hashchange", notifyIfChanged);
        win.removeEventListener("popstate", notifyIfChanged);
      };
    },
  };
}
