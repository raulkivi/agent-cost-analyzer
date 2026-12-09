// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ViewStateStorage } from "../state/view-state-storage.js";
import { rememberRoute, restoreLastRoute } from "./last-route.js";
import { formatRoute, normalizeForHost, parseRoute, type Route, type RouteCapabilities } from "./route.js";
import type { RouteSource } from "./route-source.js";
import { wiredRoute } from "./wired-route.js";

export type HistoryMode = "push" | "replace";

export interface RouteControl {
  // The source's hash as it is now, and the route the shell shows for it.
  hash: string;
  route: Route;
  // Writes the route's canonical form; nothing when that is already current.
  navigate(next: Route, how: HistoryMode): void;
  // Closing an inspector or the Projects editor (route-grammar.md §7): Back
  // when the shell pushed this entry from `parent`, else a replace with it.
  leaveTo(parent: Route): void;
  // A semantic fallback (§4.2): always a replace, normalized for the host.
  correct(next: Route): void;
}

export interface UseRouteOptions {
  // From the product profile; null until it settles, and until then the
  // shell neither normalizes nor stores the route (§4.2, first row).
  capabilities: RouteCapabilities | null;
  // Where the last route is kept, if this host keeps one.
  lastRoute?: ViewStateStorage;
}

// The one place where the route source and the shell meet. Every write goes
// through navigate, and every correction of the URL happens in the effect
// below, so no change can bounce: a route equal to the current hash is never
// written, and normalizing a normalized route changes nothing.
export function useRoute(source: RouteSource, { capabilities, lastRoute }: UseRouteOptions): RouteControl {
  useState(() => lastRoute && restoreLastRoute(source, lastRoute));
  const subscribe = useCallback((listener: () => void) => source.subscribe(listener), [source]);
  const hash = useSyncExternalStore(subscribe, () => source.current());
  const route = useMemo(() => wiredRoute(parseRoute(hash)), [hash]);
  const lastPush = useRef<{ from: string; to: string } | null>(null);

  const capabilitiesRef = useRef(capabilities);
  capabilitiesRef.current = capabilities;
  const canonical = useCallback((next: Route) => {
    const wired = wiredRoute(next);
    return formatRoute(capabilitiesRef.current ? normalizeForHost(wired, capabilitiesRef.current) : wired);
  }, []);

  const navigate = useCallback(
    (next: Route, how: HistoryMode) => {
      const target = canonical(next);
      const from = source.current();
      if (target === from) return;
      if (how === "replace") return source.replace(target);
      lastPush.current = { from, to: target };
      source.push(target);
    },
    [source, canonical],
  );

  const leaveTo = useCallback(
    (parent: Route) => {
      const pushed = lastPush.current;
      if (pushed && pushed.to === source.current() && pushed.from === canonical(parent)) source.back();
      else navigate(parent, "replace");
    },
    [source, canonical, navigate],
  );

  const correct = useCallback((next: Route) => navigate(next, "replace"), [navigate]);

  const capabilitiesKey = capabilities ? JSON.stringify(capabilities) : null;
  useEffect(() => {
    if (!capabilitiesRef.current) return;
    const target = canonical(route);
    if (target !== hash) source.replace(target);
    else if (lastRoute) rememberRoute(lastRoute, target);
  }, [hash, route, capabilitiesKey, canonical, source, lastRoute]);

  return { hash, route, navigate, leaveTo, correct };
}
