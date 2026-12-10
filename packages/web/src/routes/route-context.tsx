// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { createContext, useContext, type ReactNode } from "react";
import type { RouteControl } from "./use-route.js";

// How a feature reaches the route (architecture-plan.md, dependency
// inversion): the shell provides the control useRoute made over its route
// source, the address bar or the webview's memory, and a feature test
// provides one over a MemoryRouteSource. A feature never sees the source.
const RouteContext = createContext<RouteControl | null>(null);

export function RouteProvider({ control, children }: { control: RouteControl; children: ReactNode }) {
  return <RouteContext.Provider value={control}>{children}</RouteContext.Provider>;
}

// No default: a feature outside the shell has no route, and must not find
// one of its own.
export function useRouteControl(): RouteControl {
  const control = useContext(RouteContext);
  if (control === null) throw new Error("useRouteControl needs a RouteProvider: the shell's, or a test's over a MemoryRouteSource");
  return control;
}
