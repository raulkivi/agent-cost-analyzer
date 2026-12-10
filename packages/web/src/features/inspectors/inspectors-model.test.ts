// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { shownInspector } from "./inspectors-model.js";

const session = { id: "s1" } as Session;

describe("shownInspector", () => {
  it("names the inspector the route opens, once the session is here", () => {
    expect(shownInspector("turn", session)).toBe("turn");
    expect(shownInspector("prompt", session)).toBe("prompt");
  });

  it("shows nothing while the route names none", () => {
    expect(shownInspector("none", session)).toBeNull();
  });

  it("shows nothing before the session is here, even when the route names an inspector", () => {
    expect(shownInspector("turn", null)).toBeNull();
    expect(shownInspector("prompt", null)).toBeNull();
  });
});
