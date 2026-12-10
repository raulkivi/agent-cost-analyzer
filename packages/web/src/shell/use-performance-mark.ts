// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useEffect } from "react";
import type { PerformanceMarkName, PerformanceMarks } from "../lib/performance-marks.js";

// A §3.5 timing mark, after the commit that is `ready`. The marks keep only
// the first of each name, so a later commit cannot move it.
export function usePerformanceMark(marks: PerformanceMarks, name: PerformanceMarkName, ready: boolean): void {
  useEffect(() => {
    if (ready) {
      marks.mark(name);
    }
  }, [ready, marks, name]);
}
