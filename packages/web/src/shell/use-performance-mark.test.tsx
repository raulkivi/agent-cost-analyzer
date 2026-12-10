// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PerformanceMarks } from "../lib/performance-marks.js";
import { usePerformanceMark } from "./use-performance-mark.js";

function fakeMarks() {
  return { mark: vi.fn<PerformanceMarks["mark"]>(), read: () => ({}) } satisfies PerformanceMarks;
}

describe("usePerformanceMark", () => {
  it("marks after the commit that is ready, not before", () => {
    const marks = fakeMarks();
    const { rerender } = renderHook(({ ready }) => usePerformanceMark(marks, "data-ready", ready), { initialProps: { ready: false } });
    expect(marks.mark).not.toHaveBeenCalled();
    rerender({ ready: true });
    expect(marks.mark).toHaveBeenCalledWith("data-ready");
  });

  it("marks again each time it becomes ready, and leaves the first-time rule to the marks", () => {
    const marks = fakeMarks();
    const { rerender } = renderHook(({ ready }) => usePerformanceMark(marks, "data-ready", ready), { initialProps: { ready: true } });
    rerender({ ready: true });
    rerender({ ready: false });
    rerender({ ready: true });
    expect(marks.mark).toHaveBeenCalledTimes(2);
  });

  it("marks on mount when ready from the start", () => {
    const marks = fakeMarks();
    renderHook(() => usePerformanceMark(marks, "first-render", true));
    expect(marks.mark.mock.calls).toEqual([["first-render"]]);
  });
});
