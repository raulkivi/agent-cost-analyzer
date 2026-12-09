// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// Ledger v2 phase 0.3b: the single place the performance numbers live.
// Keys are "<sessions>x<turns>:<call>"; limits are milliseconds against the
// best of the attempts, and a call is met only when it is strictly under.
//
// REGRESSION_GUARD_MS fails the CI build. Rule (decided 2026-12-09): twice the
// slowest "best" seen on the CI runner so far, rounded up to a round number,
// with a 100 ms floor where twice the figure is under 100 ms (a 5 ms call
// doubles from noise alone). Slowest best per call on GitHub's runner (two
// runs, best of 3 each), in ms:
//   200x20:  session-list 159.3, session-detail 4.7,
//            dashboard-insights 664.0, dashboard-cost-series 700.1
//   2000x20: session-list 1448.0, session-detail 15.1,
//            dashboard-insights 7645.7, dashboard-cost-series 7749.1
// Tighten the guard to the new figures when phase 6 caches parsed sessions.
export const REGRESSION_GUARD_MS: Readonly<Record<string, number>> = {
  "200x20:session-list": 320,
  "200x20:session-detail": 100,
  "200x20:dashboard-insights": 1330,
  "200x20:dashboard-cost-series": 1400,
  "2000x20:session-list": 2900,
  "2000x20:session-detail": 100,
  "2000x20:dashboard-insights": 15300,
  "2000x20:dashboard-cost-series": 15500,
};

// TARGET_MS are the phase 6 goals on the CI machine at 2000 sessions x 20
// turns. They are reported as met or missed in the job summary and never fail
// the build. On 2026-12-09 session-detail was met; the other three were not.
export const TARGET_MS: Readonly<Record<string, number>> = {
  "2000x20:session-list": 1000,
  "2000x20:dashboard-insights": 2000,
  "2000x20:dashboard-cost-series": 2000,
  "2000x20:session-detail": 100,
};
