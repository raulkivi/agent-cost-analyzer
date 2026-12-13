// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { layoutColumnsOverTime } from "@agent-cost-analyzer/charts-core";
import { describe, expect, it } from "vitest";
import { outcomeColumnsModel } from "../lib/outcome-columns-model.js";
import { axisLabelRoom } from "./column-marks.js";
import { stackedFrame } from "./StackedColumns.js";

const counts = { success: 1, error: 0, interrupted: 0, denied: 0, unknown: 0 };

function daysModel(count: number, label: (index: number) => string = (index) => `11-${String(index + 1).padStart(2, "0")}`) {
  return outcomeColumnsModel({
    title: "Outcomes per day",
    periodLabel: "Day",
    columns: Array.from({ length: count }, (_, index) => ({ key: `2026-11-${index}`, label: label(index), counts })),
  });
}

describe("axisLabelRoom", () => {
  it("is just the gap when there are no labels", () => {
    expect(axisLabelRoom([])).toBe(6);
  });

  it("grows with the widest label, at 6px a character plus a 6px gap", () => {
    expect(axisLabelRoom(["1"])).toBe(12);
    expect(axisLabelRoom(["10-09", "9"])).toBe(36);
  });
});

describe("stackedFrame's axis labels", () => {
  const room = (count: number) => axisLabelRoom(Array.from({ length: count }, (_, index) => `11-${String(index + 1).padStart(2, "0")}`));
  const shown = (count: number) => {
    const model = daysModel(count);
    return { model, layout: layoutColumnsOverTime(model, stackedFrame(model)) };
  };

  it("labels nothing for no columns and the one column of one", () => {
    expect(shown(0).layout.axisLabels).toEqual([]);
    expect(shown(1).layout.axisLabels.map((label) => label.index)).toEqual([0]);
  });

  it("labels only the first of two dates: 28px cannot carry two 36px labels", () => {
    expect(shown(2).layout.axisLabels.map((label) => label.index)).toEqual([0]);
  });

  it("thins 5-character date labels so two shown labels are never closer than their room", () => {
    const { layout } = shown(30);
    expect(layout.axisLabels.length).toBeGreaterThan(1);
    expect(layout.axisLabels.length).toBeLessThan(30);
    for (let i = 1; i < layout.axisLabels.length; i += 1) {
      expect(layout.axisLabels[i]!.x - layout.axisLabels[i - 1]!.x).toBeGreaterThanOrEqual(room(30));
    }
  });

  it("thins a handful of dates too: five columns at 28px cannot carry 36px labels", () => {
    expect(shown(5).layout.axisLabels.map((label) => label.index)).toEqual([0, 2, 4]);
  });

  it("keeps every short label, such as turn numbers, when 28px is enough", () => {
    const model = daysModel(10, (index) => String(index));
    expect(layoutColumnsOverTime(model, stackedFrame(model)).axisLabels).toHaveLength(10);
  });
});
