// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { parseRoute } from "../../routes/route.js";
import { rollupRangeOf, withRollupRange } from "./all-sessions-rollup-model.js";

describe("rollupRangeOf", () => {
  it("reads the range of a rollup route", () => {
    expect(rollupRangeOf(parseRoute("#/analyze/rollup?range=90"))).toBe("90");
  });

  it("reads the default from any other route", () => {
    expect(rollupRangeOf(parseRoute("#/analyze/session/s1"))).toBe("30");
    expect(rollupRangeOf(parseRoute("#/analyze/dashboard?range=7"))).toBe("30");
  });
});

describe("withRollupRange", () => {
  it("changes only the range of a rollup route", () => {
    expect(withRollupRange(parseRoute("#/analyze/rollup?provider=pi-agent"), "all")).toStrictEqual({ kind: "rollup", provider: "pi-agent", range: "all" });
  });

  it("returns any other route as it is", () => {
    const route = parseRoute("#/analyze/dashboard?range=7");

    expect(withRollupRange(route, "all")).toBe(route);
  });
});
