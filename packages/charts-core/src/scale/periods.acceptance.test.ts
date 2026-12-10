// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { bucketsBetween } from "@agent-cost-analyzer/domain";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { periodsBetween, type BucketSize } from "./periods.js";

const DAY_MS = 86_400_000;
const shift = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const asBucket = (value: string): BucketSize => value as BucketSize;

describe("periodsBetween required cases (spec 6.6)", () => {
  it("day: 2026-10-30 to 2026-11-02 gives four days", () => {
    expect(periodsBetween("2026-10-30", "2026-11-02", "day")).toEqual([
      { period: "2026-10-30", start: "2026-10-30", end: "2026-10-30" },
      { period: "2026-10-31", start: "2026-10-31", end: "2026-10-31" },
      { period: "2026-11-01", start: "2026-11-01", end: "2026-11-01" },
      { period: "2026-11-02", start: "2026-11-02", end: "2026-11-02" },
    ]);
  });

  it("day: a leap year includes 2024-02-29", () => {
    const periods = periodsBetween("2024-02-28", "2024-03-01", "day");
    expect(periods.map((bucket) => bucket.period)).toEqual(["2024-02-28", "2024-02-29", "2024-03-01"]);
  });

  it("week: one date gives one ISO week that starts before since", () => {
    expect(periodsBetween("2026-09-23", "2026-09-23", "week")).toEqual([
      { period: "2026-W39", start: "2026-09-21", end: "2026-09-27" },
    ]);
  });

  it("week: 2026-12-28 to 2027-01-04 gives 2026-W53 then 2027-W01", () => {
    expect(periodsBetween("2026-12-28", "2027-01-04", "week")).toEqual([
      { period: "2026-W53", start: "2026-12-28", end: "2027-01-03" },
      { period: "2027-W01", start: "2027-01-04", end: "2027-01-10" },
    ]);
  });

  it("month: 2026-01-31 to 2026-03-01 gives three months, February ending on the 28th", () => {
    expect(periodsBetween("2026-01-31", "2026-03-01", "month")).toEqual([
      { period: "2026-01", start: "2026-01-01", end: "2026-01-31" },
      { period: "2026-02", start: "2026-02-01", end: "2026-02-28" },
      { period: "2026-03", start: "2026-03-01", end: "2026-03-31" },
    ]);
  });

  it("a span of exactly 3,660 days does not throw", () => {
    const since = "2026-01-01";
    const until = shift(since, 3659);
    expect(periodsBetween(since, until, "day")).toHaveLength(3660);
    expect(() => periodsBetween(since, until, "week")).not.toThrow();
    expect(() => periodsBetween(since, until, "month")).not.toThrow();
  });

  it("a span of exactly 3,660 days across leap days does not throw", () => {
    const since = "2000-02-28";
    expect(periodsBetween(since, shift(since, 3659), "day")).toHaveLength(3660);
  });
});

describe("periodsBetween more rules (spec 6.6)", () => {
  it.each([
    { title: "since equals until, day", since: "2026-05-05", until: "2026-05-05", bucket: "day" as const, expected: [{ period: "2026-05-05", start: "2026-05-05", end: "2026-05-05" }] },
    { title: "since equals until, month", since: "2026-02-10", until: "2026-02-10", bucket: "month" as const, expected: [{ period: "2026-02", start: "2026-02-01", end: "2026-02-28" }] },
    { title: "leap February ends on the 29th", since: "2024-02-10", until: "2024-02-10", bucket: "month" as const, expected: [{ period: "2024-02", start: "2024-02-01", end: "2024-02-29" }] },
    { title: "2026-01-01 is in ISO week 2026-W01 that starts in 2025", since: "2026-01-01", until: "2026-01-01", bucket: "week" as const, expected: [{ period: "2026-W01", start: "2025-12-29", end: "2026-01-04" }] },
    { title: "2027-01-01 still belongs to 2026-W53", since: "2027-01-01", until: "2027-01-01", bucket: "week" as const, expected: [{ period: "2026-W53", start: "2026-12-28", end: "2027-01-03" }] },
    {
      title: "month across a year boundary",
      since: "2026-12-15",
      until: "2027-01-15",
      bucket: "month" as const,
      expected: [
        { period: "2026-12", start: "2026-12-01", end: "2026-12-31" },
        { period: "2027-01", start: "2027-01-01", end: "2027-01-31" },
      ],
    },
    { title: "the earliest date is valid", since: "1970-01-01", until: "1970-01-01", bucket: "day" as const, expected: [{ period: "1970-01-01", start: "1970-01-01", end: "1970-01-01" }] },
    { title: "the last year, 9998, is valid to its last day", since: "9998-12-30", until: "9998-12-31", bucket: "day" as const, expected: [
      { period: "9998-12-30", start: "9998-12-30", end: "9998-12-30" },
      { period: "9998-12-31", start: "9998-12-31", end: "9998-12-31" },
    ] },
  ])("$title", ({ since, until, bucket, expected }) => {
    expect(periodsBetween(since, until, bucket)).toEqual(expected);
  });

  it.each([
    ["2026-10-30", "2026-11-02", "day"],
    ["2024-02-28", "2024-03-01", "day"],
    ["2026-09-23", "2026-09-23", "week"],
    ["2026-12-28", "2027-01-04", "week"],
    ["2026-01-31", "2026-03-01", "month"],
    ["2025-03-03", "2026-07-19", "week"],
    ["2025-03-03", "2026-07-19", "month"],
  ] as const)("returns bucketsBetween(%s, %s, %s) from the domain unchanged", (since, until, bucket) => {
    expect(periodsBetween(since, until, bucket)).toEqual(bucketsBetween(since, until, bucket));
  });
});

describe("periodsBetween argument checks (spec 6.6 bounds, general rules 1 and 2)", () => {
  const invalidDates: ReadonlyArray<{ title: string; value: string }> = [
    { title: "2026-02-30 (not a real date)", value: "2026-02-30" },
    { title: "2026-02-29 (not a leap year)", value: "2026-02-29" },
    { title: "2026-04-31", value: "2026-04-31" },
    { title: "2026-13-01 (month 13)", value: "2026-13-01" },
    { title: "2026-00-10 (month 0)", value: "2026-00-10" },
    { title: "2026-01-00 (day 0)", value: "2026-01-00" },
    { title: "2026-1-01 (one-digit month)", value: "2026-1-01" },
    { title: "2026-01-1 (one-digit day)", value: "2026-01-1" },
    { title: "26-01-01 (two-digit year)", value: "26-01-01" },
    { title: "2026/01/01 (slashes)", value: "2026/01/01" },
    { title: "an empty string", value: "" },
    { title: "text", value: "abcd-ef-gh" },
    { title: "a timestamp", value: "2026-01-01T00:00:00Z" },
    { title: "a leading space", value: " 2026-01-01" },
    { title: "a trailing space", value: "2026-01-01 " },
    { title: "a trailing newline", value: "2026-01-01\n" },
    { title: "1969-12-31 (before 1970)", value: "1969-12-31" },
    { title: "0000-01-01", value: "0000-01-01" },
    { title: "0099-01-01", value: "0099-01-01" },
    { title: "10000-01-01 (five-digit year)", value: "10000-01-01" },
    { title: "9999-01-01 (a bucket end could reach year 10000)", value: "9999-01-01" },
  ];

  it.each(invalidDates)("since $title throws a RangeError naming since", ({ value }) => {
    expect(() => periodsBetween(value, "2026-12-31", "day")).toThrow(RangeError);
    expect(() => periodsBetween(value, "2026-12-31", "day")).toThrow(/since/);
  });

  it.each(invalidDates)("until $title throws a RangeError naming until", ({ value }) => {
    expect(() => periodsBetween("1970-01-01", value, "day")).toThrow(RangeError);
    expect(() => periodsBetween("1970-01-01", value, "day")).toThrow(/until/);
  });

  it("checks since before until", () => {
    expect(() => periodsBetween("2026-02-30", "2026-13-45", "day")).toThrow(/since/);
  });

  it("checks the dates before the bucket", () => {
    expect(() => periodsBetween("2026-02-30", "2026-03-01", asBucket("year"))).toThrow(/since/);
    expect(() => periodsBetween("2026-02-01", "2026-03-32", asBucket("year"))).toThrow(/until/);
  });

  it("since after until throws a RangeError", () => {
    expect(() => periodsBetween("2026-10-02", "2026-10-01", "day")).toThrow(RangeError);
    expect(() => periodsBetween("2027-01-01", "2026-12-31", "month")).toThrow(RangeError);
    expect(() => periodsBetween("9999-12-31", "9999-12-30", "day")).toThrow(RangeError);
  });

  it("a span of 3,661 days throws a RangeError for every bucket size", () => {
    const since = "2026-01-01";
    const until = shift(since, 3660);
    expect(() => periodsBetween(since, until, "day")).toThrow(RangeError);
    expect(() => periodsBetween(since, until, "week")).toThrow(RangeError);
    expect(() => periodsBetween(since, until, "month")).toThrow(RangeError);
  });

  it("a span of 3,661 days across leap days throws", () => {
    const since = "2000-02-28";
    expect(() => periodsBetween(since, shift(since, 3660), "day")).toThrow(RangeError);
  });

  it("a very long span throws", () => {
    expect(() => periodsBetween("1970-01-01", "2026-01-01", "month")).toThrow(RangeError);
  });

  it.each(["year", "", "Day", "days", "WEEK", "quarter", " day"])("bucket %j throws a RangeError naming bucket", (value) => {
    expect(() => periodsBetween("2026-10-01", "2026-10-02", asBucket(value))).toThrow(RangeError);
    expect(() => periodsBetween("2026-10-01", "2026-10-02", asBucket(value))).toThrow(/bucket/);
  });

  it.each(["day", "week", "month"] as const)("bucket %s is accepted", (bucket) => {
    expect(() => periodsBetween("2026-10-01", "2026-10-02", bucket)).not.toThrow();
  });
});

describe("periodsBetween properties", () => {
  const dayArb = fc.integer({ min: 0, max: 365 * 60 }).map((offset) => shift("1970-01-01", offset));
  const bucketArb = fc.constantFrom<BucketSize>("day", "week", "month");

  it("equals the domain bucketsBetween output for any valid range", () => {
    fc.assert(
      fc.property(dayArb, fc.integer({ min: 0, max: 800 }), bucketArb, (since, span, bucket) => {
        const until = shift(since, span);
        expect(periodsBetween(since, until, bucket)).toEqual(bucketsBetween(since, until, bucket));
      }),
    );
  });

  it("buckets are contiguous, ascending and cover since to until", () => {
    fc.assert(
      fc.property(dayArb, fc.integer({ min: 0, max: 800 }), bucketArb, (since, span, bucket) => {
        const until = shift(since, span);
        const periods = periodsBetween(since, until, bucket);
        const first = periods[0];
        const last = periods[periods.length - 1];
        expect(first).toBeDefined();
        expect(last).toBeDefined();
        if (first === undefined || last === undefined) return;
        expect(first.start <= since && since <= first.end).toBe(true);
        expect(last.start <= until && until <= last.end).toBe(true);
        periods.forEach((current, index) => {
          expect(current.start <= current.end).toBe(true);
          const next = periods[index + 1];
          if (next !== undefined) {
            expect(shift(current.end, 1)).toBe(next.start);
            expect(next.period > current.period).toBe(true);
          }
        });
      }),
    );
  });

  it("weeks run Monday to Sunday", () => {
    fc.assert(
      fc.property(dayArb, fc.integer({ min: 0, max: 800 }), (since, span) => {
        periodsBetween(since, shift(since, span), "week").forEach((week) => {
          expect(new Date(`${week.start}T00:00:00Z`).getUTCDay()).toBe(1);
          expect(shift(week.start, 6)).toBe(week.end);
        });
      }),
    );
  });

  it("a span of at most 3,660 days never throws and a longer one always does", () => {
    fc.assert(
      fc.property(dayArb, fc.integer({ min: 3655, max: 3665 }), bucketArb, (since, span, bucket) => {
        const until = shift(since, span);
        if (span + 1 <= 3660) expect(() => periodsBetween(since, until, bucket)).not.toThrow();
        else expect(() => periodsBetween(since, until, bucket)).toThrow(RangeError);
      }),
      { numRuns: 40 },
    );
  });
});
