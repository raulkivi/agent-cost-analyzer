// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ViewStateStorage } from "../state/view-state-storage.js";
import { formatRoute, parseRoute } from "./route.js";
import type { RouteSource } from "./route-source.js";

// route-grammar.md §7: the canonical string of the last committed route, kept
// in the view-state storage so a start with no hash opens where the user was.
export const LAST_ROUTE_KEY = "lastRoute";

export function isEmptyHash(hash: string): boolean {
  return hash === "" || hash === "#" || hash === "#/";
}

export function rememberRoute(storage: ViewStateStorage, hash: string): void {
  storage.set(LAST_ROUTE_KEY, hash);
}

// Once, on start: only an empty hash takes the stored route, and only a
// stored string that is still its own canonical form (a later grammar may
// read it differently, so anything else is ignored).
export function restoreLastRoute(source: RouteSource, storage: ViewStateStorage): void {
  if (!isEmptyHash(source.current())) return;
  const stored = storage.get(LAST_ROUTE_KEY);
  if (typeof stored !== "string" || formatRoute(parseRoute(stored)) !== stored) return;
  source.replace(stored);
}
