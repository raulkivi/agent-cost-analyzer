// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render } from "@testing-library/react";
import { fromNullable, partition } from "@agent-cost-analyzer/charts-core";
import { describe, expect, it } from "vitest";
import { PartitionBar } from "./partition-bar.js";

const model = (counts: number[]) =>
  partition({
    title: "System prompt",
    unit: "tokens",
    partLabel: "Component",
    valueLabel: "Tokens",
    total: fromNullable(counts.reduce((sum, count) => sum + count, 0), "no total"),
    parts: counts.map((count, index) => ({ key: `component-${index}`, label: `Part ${index}`, datum: fromNullable(count, "no count") })),
  });

function segments(counts: number[]): HTMLElement[] {
  const { container } = render(<PartitionBar model={model(counts)} name="System prompt" shades={["red", "green", "blue"]} />);
  return [...container.querySelectorAll<HTMLElement>("[data-bar]")];
}

// Neighboring parts are different things, told apart by more than color
// (WCAG 1.4.1; the UI check's chart-mark rule, check 1.8).
describe("PartitionBar segments", () => {
  it("the first segment is solid, so a lone part matches the other charts' bars", () => {
    expect(segments([10])[0]!.getAttribute("data-pattern")).toBe("solid");
  });

  it("no two neighboring segments share a pattern, however many there are", () => {
    const drawn = segments([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(drawn).toHaveLength(9);
    for (let index = 1; index < drawn.length; index++) {
      expect(drawn[index]!.getAttribute("data-pattern")).not.toBe(drawn[index - 1]!.getAttribute("data-pattern"));
    }
  });

  it("names each part as a segment, so the UI check judges the parts as separate series", () => {
    expect(segments([1, 2, 3]).map((segment) => segment.getAttribute("data-segment"))).toEqual(["component-0", "component-1", "component-2"]);
  });
});
