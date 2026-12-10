// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ViewStateStorage } from "../state/view-state-storage.js";
import { browserRouteSource, type BrowserWindow } from "./browser-route-source.js";
import { MemoryRouteSource } from "./memory-route-source.js";
import type { RouteSource } from "./route-source.js";

export interface HostRoutingOptions {
  inWebview: boolean;
  window: BrowserWindow;
  // The host's view-state storage: the webview's state or localStorage.
  storage: ViewStateStorage;
}

// What differs between the hosts about the route, and nothing else
// (route-grammar.md §7, §11): where the current route lives. The standalone
// app uses the address bar. The VS Code webview has none, and its page is
// rebuilt whenever the panel is shown, so it keeps the route in memory and
// the stored last route brings it back. Both store the last route in the
// host's own view-state storage.
export function hostRouting({ inWebview, window, storage }: HostRoutingOptions): {
  routeSource: RouteSource;
  lastRouteStorage: ViewStateStorage;
  // Whether the app shows its own Back button: only where the host has no
  // browser Back (the webview), and its in-memory source can say what is behind.
  backControl: boolean;
} {
  return {
    routeSource: inWebview ? new MemoryRouteSource() : browserRouteSource(window),
    lastRouteStorage: storage,
    backControl: inWebview,
  };
}
