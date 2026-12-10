// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render, screen } from "@testing-library/react";
import { layoutTimeline } from "@agent-cost-analyzer/charts-core";
import { checkTimelineLayout } from "@agent-cost-analyzer/charts-core/testing";
import { describe, expect, it } from "vitest";
import { priceChangeList } from "../../view-models/increment3-fixtures.js";
import { toPriceChangesViewModel } from "../../view-models/price-changes.js";
import { PriceTimeline } from "./PriceTimeline.js";
import { priceTimeline, timelineEntries } from "./timeline-model.js";

// C07 (charts-core.md §7): the timeline is the core's, painted as before. The
// chart has no table toggle while §8 decision 2 is open, so none is tested.
const vm = (overrides = {}) => toPriceChangesViewModel(priceChangeList(overrides));
const marks = (container: HTMLElement) => Array.from(container.querySelectorAll("[data-mark]"));

describe("PriceTimeline under the timeline contract", () => {
  it("lays the changes out as the core's rules ask, with and without a period", () => {
    for (const model of [vm({ since: "2026-10-01", until: "2026-10-31" }), vm()]) {
      const timeline = priceTimeline(timelineEntries(model), model.range);
      expect(checkTimelineLayout(timeline, layoutTimeline(timeline, { width: 480 }))).toEqual([]);
    }
  });

  it("draws one mark per change, a label on each unless it crowds the one before, and both axis ends", () => {
    const base = priceChangeList();
    const near = vm({ since: "2026-10-01", until: "2026-12-31", changes: [base.changes[0]!, { ...base.changes[1]!, date: "2026-10-16" }] });
    const { container } = render(<PriceTimeline vm={near} />);
    expect(marks(container).map((mark) => mark.getAttribute("data-mark"))).toEqual(["documented", "observed"]);
    expect(marks(container).map((mark) => mark.querySelectorAll("text").length)).toEqual([1, 0]);
    expect(Array.from(container.querySelectorAll("text.pc-axis-end")).map((node) => node.textContent)).toEqual(["Oct 1", "Dec 31"]);
  });

  it("titles each mark with its date and kind, as before", () => {
    const { container } = render(<PriceTimeline vm={vm()} />);
    expect(marks(container).map((mark) => mark.querySelector("title")?.textContent)).toEqual(["Oct 15 (documented)", "Oct 20 (inferred)"]);
  });

  it("keeps its accessible name, counting both kinds, and offers no table toggle", () => {
    render(<PriceTimeline vm={vm()} />);
    expect(screen.getByRole("img", { name: "Price changes on a timeline, documented solid and inferred dashed: 1 documented, 1 inferred" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View as table" })).toBeNull();
  });

  it("writes one end label for a lone change", () => {
    const base = priceChangeList();
    const { container } = render(<PriceTimeline vm={vm({ changes: [base.changes[0]!] })} />);
    expect(container.querySelectorAll("text.pc-axis-end")).toHaveLength(1);
  });
});
