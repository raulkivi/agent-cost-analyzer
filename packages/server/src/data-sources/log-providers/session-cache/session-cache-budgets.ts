// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { SessionCacheBudget } from "./file-session-cache.js";

const MIB = 1024 * 1024;

// Design §4, owner decision 2 "meanwhile". The summary tier holds every listed
// file (a list scans them all, LRU's worst case); 50,000 is above the fixture
// generator's maximum of 20,000. The detail tier is a memory budget: its weight
// is the estimated heap of the built sessions (retained-size.ts), which came
// within 2% of the measured heap on real Claude Code logs. One budget per
// provider, so the standalone process holds at most 512 MiB per cached provider.
const SUMMARIES = { maxEntries: 50_000, maxWeight: 50_000 };

/** The standalone server and its stdio MCP server: one full dashboard, 500 sessions for each of four providers. */
export const STANDALONE_SESSION_CACHE_BUDGET: SessionCacheBudget = {
  summaries: SUMMARIES,
  details: { maxEntries: 2_000, maxWeight: 512 * MIB },
};

/** The VS Code extension host, which other extensions share. */
export const EXTENSION_SESSION_CACHE_BUDGET: SessionCacheBudget = {
  summaries: SUMMARIES,
  details: { maxEntries: 500, maxWeight: 128 * MIB },
};
