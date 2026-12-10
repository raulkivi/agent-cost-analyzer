// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

import { describe, expect, it } from "vitest";

import { periodsBetween } from "./periods.js";

describe("periodsBetween", () => {
  it("gives one bucket per day, inclusive of both ends", () => {
    expect(periodsBetween("2026-10-30", "2026-11-02", "day")).toEqual([
      { period: "2026-10-30", start: "2026-10-30", end: "2026-10-30" },
      { period: "2026-10-31", start: "2026-10-31", end: "2026-10-31" },
      { period: "2026-11-01", start: "2026-11-01", end: "2026-11-01" },
      { period: "2026-11-02", start: "2026-11-02", end: "2026-11-02" },
    ]);
  });

  it("includes the leap day in a leap year", () => {
    const periods = periodsBetween("2024-02-28", "2024-03-01", "day");
    expect(periods.map((bucket) => bucket.period)).toEqual(["2024-02-28", "2024-02-29", "2024-03-01"]);
  });

  it("starts a week bucket on its Monday, before since", () => {
    expect(periodsBetween("2026-09-23", "2026-09-23", "week")).toEqual([
      { period: "2026-W39", start: "2026-09-21", end: "2026-09-27" },
    ]);
  });

  it("crosses the ISO year boundary from W53 into W01", () => {
    const periods = periodsBetween("2026-12-28", "2027-01-04", "week");
    expect(periods.map((bucket) => bucket.period)).toEqual(["2026-W53", "2027-W01"]);
  });

  it("uses the real last day of each month", () => {
    expect(periodsBetween("2026-01-31", "2026-03-01", "month")).toEqual([
      { period: "2026-01", start: "2026-01-01", end: "2026-01-31" },
      { period: "2026-02", start: "2026-02-01", end: "2026-02-28" },
      { period: "2026-03", start: "2026-03-01", end: "2026-03-31" },
    ]);
  });

  it("throws RangeError for a date that is not a real calendar date", () => {
    expect(() => periodsBetween("2026-02-30", "2026-03-01", "day")).toThrow(RangeError);
  });

  it("throws RangeError for a date that does not match the ISO shape", () => {
    expect(() => periodsBetween("2026-1-01", "2026-03-01", "day")).toThrow(RangeError);
  });

  it("throws RangeError when since is after until", () => {
    expect(() => periodsBetween("2026-10-02", "2026-10-01", "day")).toThrow(RangeError);
  });

  it("throws RangeError for a span of 3,661 inclusive days", () => {
    // 1970-01-01 plus 3,660 days; inclusive that is 3,661 days.
    expect(() => periodsBetween("1970-01-01", "1980-01-09", "day")).toThrow(RangeError);
  });

  it("accepts a span of exactly 3,660 inclusive days", () => {
    const periods = periodsBetween("1970-01-01", "1980-01-08", "day");
    expect(periods).toHaveLength(3660);
  });

  it("throws RangeError for a year before 1970", () => {
    expect(() => periodsBetween("1969-12-31", "1970-01-01", "day")).toThrow(RangeError);
  });

  it("throws RangeError for an unknown bucket size", () => {
    expect(() =>
      periodsBetween("2026-01-01", "2026-02-01", "year" as "day"),
    ).toThrow(RangeError);
  });
});