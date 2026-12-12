// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useEffect, useState } from "react";
import type { ProductFeatures, ProductProfile, VendorProfileSummary } from "@agent-cost-analyzer/domain";
import { fetchHealth, type HealthResponse } from "../api-client/health.js";
import { fetchProductProfile } from "../api-client/product-profile.js";
import { fetchVendorProfiles } from "../api-client/vendor-simulation.js";
import type { PerformanceMarks } from "../lib/performance-marks.js";
import { MemoryRouteSource } from "../routes/memory-route-source.js";
import { parseRoute, routeCapabilitiesFor, type Route } from "../routes/route.js";
import type { RouteSource } from "../routes/route-source.js";
import { useProviderRoute } from "../routes/use-provider-route.js";
import { useRoute, type RouteControl } from "../routes/use-route.js";
import { useRouteNotice } from "../routes/use-route-notice.js";
import { useShellNavigation, type ShellNavigation } from "../routes/use-shell-navigation.js";
import { useLogProviders, type LogProviders } from "../state/use-log-providers.js";
import type { ViewStateStorage } from "../state/view-state-storage.js";
import { FALLBACK_FEATURES } from "./fallback-features.js";
import { usePerformanceMark } from "./use-performance-mark.js";

export interface ShellBootstrapOptions {
  performanceMarks: PerformanceMarks;
  // Where the route lives; without one, an in-memory history of this mount.
  routeSource?: RouteSource;
  lastRouteStorage?: ViewStateStorage;
  // The shell's error line.
  onError(message: string): void;
}

export interface ShellBootstrap {
  route: RouteControl;
  // The route the source holds now: newer than this render's when an event
  // arrives between a render and its effects.
  currentRoute(): Route;
  nav: ShellNavigation;
  // A semantic fallback's notice (§4.2) and how to give one.
  notice: string | null;
  notify(text: string): void;
  logProviders: LogProviders & { choose(id: string): void };
  productProfile: ProductProfile | null;
  // Whether the profile has resolved or failed: until then the header holds
  // its brand area (no product's wordmark or provider select can flash).
  profileSettled: boolean;
  // The profile's flags, or the fallback until it settles.
  features: ProductFeatures;
  health: HealthResponse | null;
  // The health request failed; health stays null, so only this tells that from still waiting.
  healthFailed: boolean;
  // The vendor profiles behind Learn's model picker and the replay's:
  // fetched here because both features share them.
  vendorProfiles: VendorProfileSummary[];
}

// What the shell sets up on start: the route over its source, the log
// providers, the product profile, the vendor profiles and the server's
// health. One hook, because its effects run in this order and so do the
// requests they make: the providers, the profile, then the health.
export function useShellBootstrap({ performanceMarks, routeSource, lastRouteStorage, onError }: ShellBootstrapOptions): ShellBootstrap {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthFailed, setHealthFailed] = useState(false);
  const [vendorProfiles, setVendorProfiles] = useState<VendorProfileSummary[]>([]);
  const [productProfile, setProductProfile] = useState<ProductProfile | null>(null);
  const [profileSettled, setProfileSettled] = useState(false);
  const features = productProfile?.features ?? FALLBACK_FEATURES;
  // The view state is the route's (task 2.2): mode, provider, session or
  // scenario, view, turn, inspector, pane and the dashboard's state.
  const [source] = useState(() => routeSource ?? new MemoryRouteSource());
  const route = useRoute(source, { capabilities: profileSettled ? routeCapabilitiesFor(features) : null, lastRoute: lastRouteStorage });
  const { notice, notify } = useRouteNotice(route.hash);
  const logProviders = useLogProviders(onError);
  useProviderRoute({ control: route, providers: logProviders, notice: notify });
  const nav = useShellNavigation(route, logProviders.activeProviderId);

  usePerformanceMark(performanceMarks, "first-render", true);

  // Once at startup. A failure is not an error the user can act on (e.g. an
  // older server without GET /api/product): the fallback features apply.
  useEffect(() => {
    fetchProductProfile()
      .then(setProductProfile)
      .catch(() => undefined)
      .finally(() => setProfileSettled(true));
  }, []);

  // Step 14.7: Analyze's Replay on picker lists the same vendor profiles.
  // onError is left out of the dependencies: a new one is no reason to fetch.
  const simulationEnabled = features.vendorSimulation;
  const sessionReplayEnabled = features.sessionReplay;
  useEffect(() => {
    if (!simulationEnabled && !sessionReplayEnabled) return;
    fetchVendorProfiles()
      .then(setVendorProfiles)
      .catch((error: Error) => onError(error.message));
  }, [simulationEnabled, sessionReplayEnabled]);

  useEffect(() => {
    fetchHealth()
      .then(setHealth)
      .catch((error: Error) => {
        setHealthFailed(true);
        onError(error.message);
      });
  }, []);

  const currentRoute = () => parseRoute(source.current());
  return { route, currentRoute, nav, notice, notify, logProviders, productProfile, profileSettled, features, health, healthFailed, vendorProfiles };
}
