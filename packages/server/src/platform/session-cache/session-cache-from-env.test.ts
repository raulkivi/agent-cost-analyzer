// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { SESSION_CACHE_ENV, sessionCacheEnabledFromEnv } from "./session-cache-from-env.js";

// Owner decision 3 "meanwhile": an environment variable turns the session
// cache off, with no user interface.
describe("sessionCacheEnabledFromEnv", () => {
  it("names the variable AGENT_COST_ANALYZER_SESSION_CACHE", () => {
    expect(SESSION_CACHE_ENV).toBe("AGENT_COST_ANALYZER_SESSION_CACHE");
  });

  it.each([undefined, "", "on", "ON", " 1 ", "true"])("keeps the cache on for %j", (value) => {
    expect(sessionCacheEnabledFromEnv({ [SESSION_CACHE_ENV]: value })).toBe(true);
  });

  it.each(["off", "Off", " 0", "false"])("turns the cache off for %j", (value) => {
    expect(sessionCacheEnabledFromEnv({ [SESSION_CACHE_ENV]: value })).toBe(false);
  });

  it("refuses any other value, naming the variable and the accepted values", () => {
    expect(() => sessionCacheEnabledFromEnv({ [SESSION_CACHE_ENV]: "disabled" })).toThrow(
      'AGENT_COST_ANALYZER_SESSION_CACHE must be "on" or "off", not "disabled"',
    );
  });

  it("is on with an empty environment", () => {
    expect(sessionCacheEnabledFromEnv({})).toBe(true);
  });
});
