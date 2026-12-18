// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { EXTENSION_SESSION_CACHE_BUDGET, STANDALONE_SESSION_CACHE_BUDGET } from "./session-cache-budgets.js";
import { FileSessionCache } from "./file-session-cache.js";

const MIB = 1024 * 1024;

// Design §4 and owner decision 2's "meanwhile" values.
describe("session cache budgets", () => {
  it("holds every listed file in the summary tier on both hosts", () => {
    for (const budget of [STANDALONE_SESSION_CACHE_BUDGET, EXTENSION_SESSION_CACHE_BUDGET]) {
      expect(budget.summaries).toEqual({ maxEntries: 50_000, maxWeight: 50_000 });
    }
  });

  it("bounds the standalone detail tier at 2,000 sessions and 512 MiB of estimated heap", () => {
    expect(STANDALONE_SESSION_CACHE_BUDGET.details).toEqual({ maxEntries: 2_000, maxWeight: 512 * MIB });
  });

  it("bounds the extension's detail tier at 500 sessions and 128 MiB of estimated heap, as the host is shared", () => {
    expect(EXTENSION_SESSION_CACHE_BUDGET.details).toEqual({ maxEntries: 500, maxWeight: 128 * MIB });
  });

  it("is accepted by the cache", () => {
    expect(() => new FileSessionCache({ salt: "cc1", budget: STANDALONE_SESSION_CACHE_BUDGET })).not.toThrow();
    expect(() => new FileSessionCache({ salt: "cc1", budget: EXTENSION_SESSION_CACHE_BUDGET })).not.toThrow();
  });
});
