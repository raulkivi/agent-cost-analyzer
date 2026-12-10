// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// Ledger v2 phase 0.3b: the single place the performance numbers live.
// Keys are "<sessions>x<turns>:<call>"; limits are milliseconds against the
// best of the attempts, and a call is met only when it is strictly under.
//
// REGRESSION_GUARD_MS fails the CI build on either series. Rule (decided
// 2026-12-09): twice the slowest "best" seen on the CI runner so far, rounded
// up to a round number, with a 100 ms floor where twice the figure is under
// 100 ms (a 5 ms call doubles from noise alone). The plain names are the cold
// series (a new service per attempt). Slowest best per call on GitHub's
// runner before the session cache (two runs, best of 3 each), in ms:
//   200x20:  session-list 159.3, session-detail 4.7,
//            dashboard-insights 664.0, dashboard-cost-series 700.1
//   2000x20: session-list 1448.0, session-detail 15.1,
//            dashboard-insights 7645.7, dashboard-cost-series 7749.1
// Re-based 2026-12-10 on nine CI runs of main with the session cache
// (session-cache.md §11.4; the cache also sped up cold calls, so the figures
// above no longer describe the code). Slowest best, cold, in ms:
//   200x20:  session-list 168.1, session-detail 4.6,
//            dashboard-insights 493.0, dashboard-cost-series 531.6
//   2000x20: session-list 1575.9, session-detail 20.2,
//            dashboard-insights 2450.3, dashboard-cost-series 2532.4
export const REGRESSION_GUARD_MS: Readonly<Record<string, number>> = {
  "200x20:session-list": 340,
  "200x20:session-detail": 100,
  "200x20:dashboard-insights": 990,
  "200x20:dashboard-cost-series": 1070,
  "2000x20:session-list": 3200,
  "2000x20:session-detail": 100,
  "2000x20:dashboard-insights": 4910,
  "2000x20:dashboard-cost-series": 5070,
  // Warm series, re-based 2026-12-10 on the first CI runs with the session
  // cache (nine runs on main, session-cache.md §11.4): same rule, rounded up
  // to 10 ms, 100 ms floor. Slowest best ms on CI:
  //   200x20:  session-list-warm 3.2, session-detail-warm 1.2,
  //            dashboard-insights-warm 133.2, dashboard-cost-series-warm 163.8
  //   2000x20: session-list-warm 30.6, session-detail-warm 0.6,
  //            dashboard-insights-warm 440.2, dashboard-cost-series-warm 536.5
  "200x20:session-list-warm": 100,
  "200x20:session-detail-warm": 100,
  "200x20:dashboard-insights-warm": 270,
  "200x20:dashboard-cost-series-warm": 330,
  "2000x20:session-list-warm": 100,
  "2000x20:session-detail-warm": 100,
  "2000x20:dashboard-insights-warm": 890,
  "2000x20:dashboard-cost-series-warm": 1080,
};

// TARGET_MS are the phase 6 goals on the CI machine at 2000 sessions x 20
// turns. Owner decision 2026-12-10: they are ENFORCED on repeat calls, which
// the session cache serves, so a warm call that is not under its target fails
// the build. COLD_TARGET_MS are the same limits on first calls and are only
// reported ("missed (first call, not enforced)"). The nine CI runs behind the
// warm guards had every warm call under its target with margin (slowest best:
// list 30.6 ms of 1000, insights 440.2 of 2000, cost series 536.5 of 2000,
// detail 0.6 of 100).
export const TARGET_MS: Readonly<Record<string, number>> = {
  "2000x20:session-list-warm": 1000,
  "2000x20:dashboard-insights-warm": 2000,
  "2000x20:dashboard-cost-series-warm": 2000,
  "2000x20:session-detail-warm": 100,
};

export const COLD_TARGET_MS: Readonly<Record<string, number>> = {
  "2000x20:session-list": 1000,
  "2000x20:dashboard-insights": 2000,
  "2000x20:dashboard-cost-series": 2000,
  "2000x20:session-detail": 100,
};
