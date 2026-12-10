// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useEffect, useRef } from "react";
import type { LogProviders } from "../state/use-log-providers.js";
import { parseRoute, type Route } from "./route.js";
import type { RouteControl } from "./use-route.js";

// The log source an Analyze route names, if it names one.
export function routeProvider(route: Route): string | undefined {
  return route.kind === "analyze" || route.kind === "session" || route.kind === "rollup" ? route.provider : undefined;
}

// Whether the server reads the provider the route names, so the route's
// session can be fetched (fetchSession reads the active provider).
export function providerReady(route: Route, providers: LogProviders): boolean {
  if (providers.status === "failed") return true;
  const wanted = routeProvider(route);
  return providers.status === "ready" && providers.pendingProviderId === undefined && (wanted === undefined || wanted === providers.activeProviderId);
}

interface ProviderRouteOptions {
  control: Pick<RouteControl, "hash" | "route" | "correct" | "isCurrent">;
  providers: LogProviders & { choose(id: string): void };
  notice(text: string): void;
}

// route-grammar.md §4.2 and §10: a route that names another log source makes
// it the server's active one, as Savings "Open in Analyze" does; a source the
// server does not list falls back to the active one's list with a notice.
// One exception: a route the shell wrote before the server's active provider
// was known named the default provider only as a placeholder, so it adopts
// the active one instead of switching the server.
export function useProviderRoute({ control, providers, notice }: ProviderRouteOptions): void {
  const { hash, route, correct, isCurrent } = control;
  // The provider the address named at start: only that one is the user's.
  const startProvider = useRef(routeProvider(parseRoute(hash)));
  const seenReady = useRef(false);
  const wanted = routeProvider(route);
  const { status, activeProviderId, pendingProviderId, failedProviderId, providers: list, choose } = providers;

  useEffect(() => {
    // An older render's run waits for the newer route's, which follows.
    if (status !== "ready" || !isCurrent()) return;
    const firstReady = !seenReady.current;
    seenReady.current = true;
    if (wanted === undefined || (route.kind !== "analyze" && route.kind !== "session" && route.kind !== "rollup")) return;
    if (pendingProviderId === wanted) return;
    // A switch under way to another provider is overtaken, even by the active one.
    if (wanted === activeProviderId && pendingProviderId === undefined) return;
    const listRoute: Route = { kind: "analyze", provider: activeProviderId, view: route.kind === "rollup" ? "turns" : route.view };
    if (firstReady && wanted !== startProvider.current) {
      correct({ ...route, provider: activeProviderId });
    } else if (!list.some((provider) => provider.id === wanted)) {
      notice(`Unknown log source ${wanted}`);
      correct(listRoute);
    } else if (failedProviderId === wanted) {
      correct(listRoute);
    } else {
      choose(wanted);
    }
    // Runs per route and per answer of the server.
  }, [hash, status, wanted, activeProviderId, pendingProviderId, failedProviderId, list]);
}
