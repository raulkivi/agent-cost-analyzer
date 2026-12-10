// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { alignToPeriods } from "./align.js";
import { known, unknown } from "./datum.js";

const periods = [
  { key: "2026-10-09", label: "Oct 9" },
  { key: "2026-10-10", label: "Oct 10" },
  { key: "2026-10-11", label: "Oct 11" },
];

describe("alignToPeriods", () => {
  it("keeps the axis order and fills a period with no entry as idle, a known 0 over no turns", () => {
    const aligned = alignToPeriods(periods, new Map([["2026-10-11", known(2)]]), { absent: "idle" });
    expect(aligned.map(({ period }) => period.key)).toEqual(["2026-10-09", "2026-10-10", "2026-10-11"]);
    expect(aligned[0]!.datum).toEqual(known(0, { coverage: { known: 0, total: 0 } }));
    expect(aligned[2]!.datum).toEqual(known(2));
  });

  it("fills a period with no entry as unknown when the source could not read it", () => {
    const aligned = alignToPeriods(periods, new Map(), { absent: "unknown", reason: "No log covers this day" });
    expect(aligned.map(({ datum }) => datum)).toEqual([unknown("No log covers this day"), unknown("No log covers this day"), unknown("No log covers this day")]);
  });

  it("refuses an entry outside the axis, so no figure is silently left out", () => {
    expect(() => alignToPeriods(periods, new Map([["2026-10-12", known(1)]]), { absent: "idle" })).toThrow(RangeError);
  });

  it("refuses a period key that repeats", () => {
    expect(() => alignToPeriods([...periods, periods[0]!], new Map(), { absent: "idle" })).toThrow(RangeError);
  });

  it("refuses an empty reason for unknown periods", () => {
    expect(() => alignToPeriods(periods, new Map(), { absent: "unknown", reason: "" })).toThrow(RangeError);
  });
});
