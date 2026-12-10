// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Session } from "@agent-cost-analyzer/domain";
import type { Inspector } from "../../routes/route.js";

// Which inspector is on screen: the one the route names, and only once the
// open session is here to inspect.
export function shownInspector(inspector: Inspector, session: Session | null): "turn" | "prompt" | null {
  if (session === null || inspector === "none") return null;
  return inspector;
}
