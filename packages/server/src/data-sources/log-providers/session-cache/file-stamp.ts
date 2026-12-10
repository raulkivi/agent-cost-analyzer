// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

export const MAX_FILE_SIZE = 9_007_199_254_740_991;
export const MAX_ABS_TIME_MS = 8_640_000_000_000_000;
export const MAX_SETTLE_WINDOW_MS = 86_400_000;
export const DEFAULT_SETTLE_WINDOW_MS = 3_000;
export const MAX_SALT_LENGTH = 256;
export const MAX_STAMPS = 10_000;

export interface FileStamp {
  readonly size: number;
  readonly mtimeMs: number;
  readonly ctimeMs: number;
}

const STAMP_MESSAGE = "stamp must be an object with size, mtimeMs and ctimeMs";
const SIZE_MESSAGE = "size must be an integer from 0 to 9007199254740991";
const MTIME_MESSAGE =
  "mtimeMs must be a finite number from -8640000000000000 to 8640000000000000";
const CTIME_MESSAGE =
  "ctimeMs must be a finite number from -8640000000000000 to 8640000000000000";

// -0 behaves as 0 everywhere downstream, so the normalized form is stored
// once here instead of being re-checked at every consumer.
function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function isWithinTimeBounds(value: unknown): boolean {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= -MAX_ABS_TIME_MS &&
    value <= MAX_ABS_TIME_MS
  );
}

export function toFileStamp(input: unknown): FileStamp {
  if (typeof input !== "object" || input === null) {
    throw new RangeError(STAMP_MESSAGE);
  }
  const fields = input as { size?: unknown; mtimeMs?: unknown; ctimeMs?: unknown };
  const size = fields.size;
  if (typeof size !== "number" || !Number.isInteger(size) || size < 0 || size > MAX_FILE_SIZE) {
    throw new RangeError(SIZE_MESSAGE);
  }
  if (!isWithinTimeBounds(fields.mtimeMs)) {
    throw new RangeError(MTIME_MESSAGE);
  }
  if (!isWithinTimeBounds(fields.ctimeMs)) {
    throw new RangeError(CTIME_MESSAGE);
  }
  return {
    size: normalizeZero(size),
    mtimeMs: normalizeZero(fields.mtimeMs as number),
    ctimeMs: normalizeZero(fields.ctimeMs as number),
  };
}

export function stampToken(stamp: FileStamp | null): string {
  if (stamp === null) {
    return "absent";
  }
  const normalized = toFileStamp(stamp);
  return `${String(normalized.size)}:${String(normalized.mtimeMs)}:${String(normalized.ctimeMs)}`;
}

export function versionOf(salt: string, stamps: readonly (FileStamp | null)[]): string {
  if (
    typeof salt !== "string" ||
    salt.length > MAX_SALT_LENGTH ||
    salt.includes("|")
  ) {
    throw new RangeError("salt must be a string of at most 256 characters without |");
  }
  if (
    !Array.isArray(stamps) ||
    stamps.length < 1 ||
    stamps.length > MAX_STAMPS ||
    stamps[0] === null
  ) {
    throw new RangeError(
      "stamps must be an array of 1 to 10000 items whose first item is not null",
    );
  }
  const tokens: string[] = [];
  for (const stamp of stamps) {
    tokens.push(stampToken(stamp));
  }
  return [salt, ...tokens].join("|");
}

export function isSettled(stamp: FileStamp, nowMs: number, windowMs: number): boolean {
  const normalized = toFileStamp(stamp);
  if (!isWithinTimeBounds(nowMs)) {
    throw new RangeError(
      "nowMs must be a finite number from -8640000000000000 to 8640000000000000",
    );
  }
  if (
    typeof windowMs !== "number" ||
    !Number.isInteger(windowMs) ||
    windowMs < 0 ||
    windowMs > MAX_SETTLE_WINDOW_MS
  ) {
    throw new RangeError("windowMs must be an integer from 0 to 86400000");
  }
  const newest = Math.max(normalized.mtimeMs, normalized.ctimeMs);
  return nowMs - newest >= windowMs;
}