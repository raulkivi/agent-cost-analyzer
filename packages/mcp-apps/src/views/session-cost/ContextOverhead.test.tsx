// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ContextOverheadView, MeasureView } from "../../view-models/index.js";
import { ContextOverhead } from "./ContextOverhead.js";

const measure = (text: string): MeasureView => ({ text, known: true, estimate: false });

const overheadOf = (components: { label: string; value: number }[]): ContextOverheadView => {
  const total = components.reduce((sum, component) => sum + component.value, 0);
  return {
    systemPrompt: {
      tokens: measure(`${total} tokens`),
      value: total,
      components: components.map((component) => ({
        label: component.label,
        tokens: measure(`${component.value} tokens`),
        value: component.value,
      })),
    },
  };
};

const segmentBackgrounds = (overhead: ContextOverheadView): string[] => {
  const { container } = render(<ContextOverhead overhead={overhead} />);
  const spans = Array.from(container.querySelectorAll<HTMLSpanElement>(".view-stack > span"));
  return spans.map((span) => span.style.backgroundColor);
};

describe("ContextOverhead colours", () => {
  it("colours a single segment with the chart's data accent", () => {
    const backgrounds = segmentBackgrounds(overheadOf([{ label: "Instructions", value: 1000 }]));
    expect(backgrounds).toEqual(["var(--color-accent)"]);
  });

  it("colours the second segment differently from the first", () => {
    const [first, second] = segmentBackgrounds(
      overheadOf([
        { label: "Instructions", value: 600 },
        { label: "Tools", value: 400 },
      ]),
    );
    expect(first).toBe("var(--color-accent)");
    expect(second).toBeDefined();
    expect(second).not.toBe(first);
  });
});

// C02 (charts-core.md §7): a component with no count is not left out. A
// hatched marker labeled "unknown" stands for it after the known segments, and
// the table reads the total as partly known.
const withUnknownTools: ContextOverheadView = {
  systemPrompt: {
    tokens: measure("1000 tokens"),
    value: 1000,
    components: [
      { label: "Instructions", tokens: measure("600 tokens"), value: 600 },
      { label: "Tool definitions", tokens: { text: "Unknown", known: false, estimate: false }, value: null },
    ],
  },
};

describe("ContextOverhead unknown component", () => {
  const spans = (overhead: ContextOverheadView) => {
    const { container } = render(<ContextOverhead overhead={overhead} />);
    return Array.from(container.querySelectorAll<HTMLSpanElement>(".view-stack > span"));
  };

  it("keeps the marker after the known segments, each segment sized by the core's layout", () => {
    const all = spans(withUnknownTools);
    expect(all.map((span) => span.hasAttribute("data-unknown"))).toEqual([false, false, true]);
    const widths = all.map((span) => Number.parseFloat(span.style.width));
    expect(widths[0]).toBeCloseTo(55.2, 6);
    expect(widths[1]).toBeCloseTo(36.8, 6);
    expect(widths[2]).toBeCloseTo(8, 6);
    expect(all[2]!.getAttribute("title")).toBe("unknown");
  });

  it("still colors the known segments from the same shades, the marker none", () => {
    const all = spans(withUnknownTools);
    expect(all[0]!.style.backgroundColor).toBe("var(--color-accent)");
    expect(all[1]!.style.backgroundColor).toBe("var(--color-accent-fill-active)");
    expect(all[2]!.style.backgroundColor).toBe("");
  });

  it("says in the chart's name how many components are unknown, and keeps the legend's Unknown", () => {
    render(<ContextOverhead overhead={withUnknownTools} />);
    expect(screen.getByRole("img", { name: /^System prompt 1000 tokens: Instructions 600 tokens, Tool definitions Unknown; 1 component unknown$/ })).toBeInTheDocument();
    expect(screen.getByText("Tool definitions Unknown")).toBeInTheDocument();
  });

  it("offers the table, with the unknown component's word and the total as partly known", () => {
    render(<ContextOverhead overhead={withUnknownTools} />);
    fireEvent.click(screen.getByRole("button", { name: "View as table" }));
    const rows = Array.from(document.querySelectorAll("tbody tr, tfoot tr")).map((row) => Array.from(row.querySelectorAll("th, td")).map((cell) => cell.textContent));
    expect(rows).toEqual([
      ["Instructions", "600 tokens", "60.0%", ""],
      ["Tool definitions", "unknown", "", "No token count for this component"],
      ["Other", "400", "40.0%", ""],
      ["Total", "1000 tokens", "100.0%", "1 of 2 components known"],
    ]);
  });

  it("draws only the marker when no component has a count and the total is unknown", () => {
    const lost: ContextOverheadView = { systemPrompt: { tokens: { text: "Unknown", known: false, estimate: false }, value: null, components: [{ label: "Tools", tokens: { text: "Unknown", known: false, estimate: false }, value: null }] } };
    expect(spans(lost).map((span) => span.hasAttribute("data-unknown"))).toEqual([true]);
  });

  it("draws no bar and offers no table when there is nothing to show", () => {
    const empty: ContextOverheadView = { systemPrompt: { tokens: measure("0 tokens"), value: 0, components: [] } };
    expect(spans(empty)).toEqual([]);
    expect(screen.queryByRole("button", { name: "View as table" })).toBeNull();
  });
});
