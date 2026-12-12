// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { serverLine, serverStatusOf, serverWarning } from "./server-status.js";

const ok = serverStatusOf({ status: "ok", version: "1.0.0" }, false);
const degraded = serverStatusOf({ status: "degraded", version: "1.0.0" }, false);
const checking = serverStatusOf(null, false);
const failed = serverStatusOf(null, true);

describe("server status", () => {
  it("maps health and failure to a state; a health response wins over an earlier failure flag", () => {
    expect(checking).toEqual({ kind: "checking" });
    expect(failed).toEqual({ kind: "unreachable" });
    expect(serverStatusOf({ status: "ok", version: "1.0.0" }, true)).toEqual(ok);
  });

  it("the panel line says what is known", () => {
    expect(serverLine(ok)).toBe("Server: ok · v1.0.0");
    expect(serverLine(checking)).toBe("Server: checking…");
    expect(serverLine(degraded)).toBe("Server: degraded · v1.0.0");
    expect(serverLine(failed)).toBe("Server: unreachable");
  });

  it("the header warns only for a non-ok status or a failed request", () => {
    expect(serverWarning(ok)).toBeNull();
    expect(serverWarning(checking)).toBeNull();
    expect(serverWarning(degraded)).toBe("Server: degraded");
    expect(serverWarning(failed)).toBe("Server unreachable");
  });
});
