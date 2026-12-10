// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ColumnsSpec } from "./columns-chart.js";

// The view box of the two per-day charts (daily AI Credits, failed calls per
// day). At the narrow 18-unit font a date like "Oct 28" is ~60 units wide;
// 6 labels across the 532-unit plot are at least 88 apart, so they never touch.
export const DAILY_SPEC: ColumnsSpec = {
  width: 566,
  height: 116,
  left: 30,
  top: 10,
  base: 98,
  tickGap: 5,
  labelY: 112,
  zeroStub: true,
  frame: { yAxis: "data", bar: { fraction: 0.7, min: 1, max: 48 }, labels: { maxLabels: 6 } },
};
