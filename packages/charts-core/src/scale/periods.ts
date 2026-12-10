// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// Date-range validation and bucketing for chart x-axes, per the spec in
// docs/plans/ledger-v2/charts-core.md §6.6. The bucketing itself lives
// in @agent-cost-analyzer/domain; this module only guards the inputs so
// a bad range fails here, before any bucket is built.

import { bucketsBetween } from "@agent-cost-analyzer/domain";

export type BucketSize = "day" | "week" | "month";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MIN_YEAR = 1970;
// Not 9999: a week or month that ends in year 10000 has a five-digit
// year, which breaks the string comparison of dates in the domain.
const MAX_YEAR = 9998;
// Ten years of months plus one, the longest daily span a chart axis asks
// for without scrolling.
const MAX_SPAN_DAYS = 3660;
const DAY_MS = 86400000;
const BUCKET_SIZES: readonly string[] = ["day", "week", "month"];

// Validates the shape and the real-calendar-date round trip, and returns
// the UTC millisecond timestamp for the ordering and span checks.
function checkDate(name: string, value: string): number {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
    throw new RangeError(`${name} must match the YYYY-MM-DD pattern, got ${value}`);
  }
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  if (year < MIN_YEAR || year > MAX_YEAR) {
    throw new RangeError(`${name} year must be from ${MIN_YEAR} to ${MAX_YEAR}, got ${year}`);
  }
  const time = Date.UTC(year, month - 1, day);
  const roundTripped = new Date(time);
  // Date.UTC normalizes out-of-range fields (2026-02-30 becomes March
  // 2), so only the round trip proves the date exists.
  if (
    roundTripped.getUTCFullYear() !== year ||
    roundTripped.getUTCMonth() !== month - 1 ||
    roundTripped.getUTCDate() !== day
  ) {
    throw new RangeError(`${name} must be a real calendar date, got ${value}`);
  }
  return time;
}

export function periodsBetween(
  since: string,
  until: string,
  bucket: BucketSize,
): { period: string; start: string; end: string }[] {
  // Checks run in signature order, before any bucket is built. Each
  // failure names the offending argument.
  const sinceTime = checkDate("since", since);
  const untilTime = checkDate("until", until);
  if (sinceTime > untilTime) {
    throw new RangeError(`since (${since}) must be on or before until (${until})`);
  }
  const days = (untilTime - sinceTime) / DAY_MS + 1;
  if (days > MAX_SPAN_DAYS) {
    throw new RangeError(
      `the span from ${since} to ${until} is ${days} days, at most ${MAX_SPAN_DAYS} are allowed`,
    );
  }
  if (!BUCKET_SIZES.includes(bucket)) {
    throw new RangeError(
      `bucket must be one of ${BUCKET_SIZES.join(", ")}, got ${String(bucket)}`,
    );
  }
  return bucketsBetween(since, until, bucket);
}