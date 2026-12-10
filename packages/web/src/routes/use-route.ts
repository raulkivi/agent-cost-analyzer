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
  // The host's own Back control (the VS Code webview has no browser Back):
  // whether the source has an entry behind this one, and one step back to it.
  canGoBack: boolean;
  back(): void;
  // A semantic fallback (§4.2): always a replace, normalized for the host.
  // Dropped when the source has moved past the latest render's route.
  correct(next: Route): void;
  // Whether the source still holds the latest render's route: false in an
  // effect of an older render that runs after a click has moved it.
  isCurrent(): boolean;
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
// written, and normalizing a normalized route changes nothing. Neither the
// effect nor correct writes over a route that is newer than their render.
export function useRoute(source: RouteSource, { capabilities, lastRoute }: UseRouteOptions): RouteControl {
  useState(() => lastRoute && restoreLastRoute(source, lastRoute));
  const subscribe = useCallback((listener: () => void) => source.subscribe(listener), [source]);
  const hash = useSyncExternalStore(subscribe, () => source.current());
  const canGoBack = useSyncExternalStore(subscribe, () => source.canGoBack?.() ?? false);
  const back = useCallback(() => source.back(), [source]);
  const route = useMemo(() => wiredRoute(parseRoute(hash)), [hash]);
  const lastPush = useRef<{ from: string; to: string } | null>(null);
  // The hash the latest render showed. React runs a render's effects before
  // it renders a newer update, so an effect can run after a click has already
  // moved the source: what it computed from its render's route is stale then.
  const renderedHash = useRef(hash);
  renderedHash.current = hash;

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

  // A stale correction is dropped; the render of the newer route runs the
  // effects again, which correct it if it needs it.
  const isCurrent = useCallback(() => source.current() === renderedHash.current, [source]);
  const correct = useCallback(
    (next: Route) => {
      if (isCurrent()) navigate(next, "replace");
    },
    [isCurrent, navigate],
  );

  const capabilitiesKey = capabilities ? JSON.stringify(capabilities) : null;
  useEffect(() => {
    if (!capabilitiesRef.current || source.current() !== hash) return;
    const target = canonical(route);
    if (target !== hash) source.replace(target);
    else if (lastRoute) rememberRoute(lastRoute, target);
  }, [hash, route, capabilitiesKey, canonical, source, lastRoute]);

  return { hash, route, navigate, leaveTo, correct, isCurrent, canGoBack, back };
}
