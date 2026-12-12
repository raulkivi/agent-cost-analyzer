// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { HealthResponse } from "../api-client/health.js";

// What the shell knows about the server: the health request is pending, came
// back, or failed (an older or stopped server, a dropped connection).
export type ServerStatus =
  | { kind: "checking" }
  | { kind: "reported"; status: string; version: string }
  | { kind: "unreachable" };

export function serverStatusOf(health: HealthResponse | null, failed: boolean): ServerStatus {
  if (health) return { kind: "reported", status: health.status, version: health.version };
  return failed ? { kind: "unreachable" } : { kind: "checking" };
}

// The muted line at the foot of the Display panel; always present.
export function serverLine(server: ServerStatus): string {
  switch (server.kind) {
    case "checking":
      return "Server: checking…";
    case "unreachable":
      return "Server: unreachable";
    case "reported":
      return `Server: ${server.status} · v${server.version}`;
  }
}

// The header's warning, or null while the server is fine or still being asked.
export function serverWarning(server: ServerStatus): string | null {
  if (server.kind === "unreachable") return "Server unreachable";
  if (server.kind === "reported" && server.status !== "ok") return `Server: ${server.status}`;
  return null;
}
