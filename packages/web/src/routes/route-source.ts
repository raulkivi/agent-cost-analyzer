// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// Where the shell reads and writes the route's string form (route-grammar.md
// §7). The shell and its hooks depend on this seam, never on `window`: the
// browser implementation sits over the address bar and session history, and
// the in-memory one serves tests and hosts without an address bar.
export interface RouteSource {
  // The current hash, e.g. "#/analyze/session/s1"; "" when there is none.
  current(): string;
  // A new history entry after the current one; entries after it are dropped.
  push(hash: string): void;
  // Replaces the current entry.
  replace(hash: string): void;
  // One entry back, as the browser's Back button does. May apply later.
  back(): void;
  // Whether back() has an entry to go to. Only a source that keeps its own
  // history can say: the browser's lives in the address bar and the browser's
  // own Back button, so its host needs no Back control and this is absent.
  // Changes with push and back, and is announced to subscribers like them.
  canGoBack?(): boolean;
  // Called after every change of current(): the shell's own push and replace,
  // and the user's Back, Forward or edit of the address. Returns unsubscribe.
  subscribe(listener: () => void): () => void;
}
