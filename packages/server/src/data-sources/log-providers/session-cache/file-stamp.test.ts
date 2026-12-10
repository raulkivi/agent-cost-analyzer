// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import { isSettled, stampToken, toFileStamp, versionOf } from "./file-stamp.js";
import type { FileStamp } from "./file-stamp.js";

// Message constants, repeated here on purpose: a test that copies the
// implementation's strings would keep passing if the implementation changed them.
const STAMP_MESSAGE = "stamp must be an object with size, mtimeMs and ctimeMs";
const SIZE_MESSAGE = "size must be an integer from 0 to 9007199254740991";
const MTIME_MESSAGE = "mtimeMs must be a finite number from -8640000000000000 to 8640000000000000";
const CTIME_MESSAGE = "ctimeMs must be a finite number from -8640000000000000 to 8640000000000000";
const SALT_MESSAGE = "salt must be a string of at most 256 characters without |";
const STAMPS_MESSAGE = "stamps must be an array of 1 to 10000 items whose first item is not null";
const NOW_MESSAGE = "nowMs must be a finite number from -8640000000000000 to 8640000000000000";
const WINDOW_MESSAGE = "windowMs must be an integer from 0 to 86400000";

function expectError(fn: () => unknown, expected: ErrorConstructor, message: string): void {
  let caught: unknown = null;
  let threw = false;
  try {
    fn();
  } catch (error) {
    caught = error;
    threw = true;
  }
  expect(threw).toBe(true);
  expect(caught).toBeInstanceOf(expected);
  expect((caught as Error).message).toBe(message);
}

const A: FileStamp = { size: 10, mtimeMs: 1765370000123.25, ctimeMs: 1765370000999 };
const B: FileStamp = { size: 20, mtimeMs: 5, ctimeMs: 6 };
const TOKEN_A = "10:1765370000123.25:1765370000999";
const TOKEN_B = "20:5:6";

describe("toFileStamp", () => {
  it("FS1 accepts a zero stamp", () => {
    expect(toFileStamp({ size: 0, mtimeMs: 0, ctimeMs: 0 })).toEqual({
      size: 0,
      mtimeMs: 0,
      ctimeMs: 0,
    });
  });

  it("FS2 keeps sizes above 2^31 and 2^32 exact", () => {
    expect(toFileStamp({ size: 2147483648, mtimeMs: 0, ctimeMs: 0 }).size).toBe(2147483648);
    expect(toFileStamp({ size: 4294967296, mtimeMs: 0, ctimeMs: 0 }).size).toBe(4294967296);
  });

  it("FS3 accepts the largest exact integer size", () => {
    expect(toFileStamp({ size: 9007199254740991, mtimeMs: 0, ctimeMs: 0 }).size).toBe(
      9007199254740991,
    );
  });

  it("FS4 rejects a size one past MAX_SAFE_INTEGER", () => {
    expectError(
      () => toFileStamp({ size: 9007199254740992, mtimeMs: 0, ctimeMs: 0 }),
      RangeError,
      SIZE_MESSAGE,
    );
  });

  it("FS5 rejects a size of 1e20", () => {
    expectError(() => toFileStamp({ size: 1e20, mtimeMs: 0, ctimeMs: 0 }), RangeError, SIZE_MESSAGE);
  });

  it("FS6 rejects a negative size", () => {
    expectError(() => toFileStamp({ size: -1, mtimeMs: 0, ctimeMs: 0 }), RangeError, SIZE_MESSAGE);
  });

  it("FS7 rejects a fractional size", () => {
    expectError(() => toFileStamp({ size: 1.5, mtimeMs: 0, ctimeMs: 0 }), RangeError, SIZE_MESSAGE);
  });

  it("FS8 rejects NaN and infinite sizes", () => {
    expectError(() => toFileStamp({ size: Number.NaN, mtimeMs: 0, ctimeMs: 0 }), RangeError, SIZE_MESSAGE);
    expectError(
      () => toFileStamp({ size: Number.POSITIVE_INFINITY, mtimeMs: 0, ctimeMs: 0 }),
      RangeError,
      SIZE_MESSAGE,
    );
    expectError(
      () => toFileStamp({ size: Number.NEGATIVE_INFINITY, mtimeMs: 0, ctimeMs: 0 }),
      RangeError,
      SIZE_MESSAGE,
    );
  });

  it("FS9 rejects a string or bigint size without coercion", () => {
    expectError(() => toFileStamp({ size: "10", mtimeMs: 0, ctimeMs: 0 }), RangeError, SIZE_MESSAGE);
    expectError(() => toFileStamp({ size: 10n, mtimeMs: 0, ctimeMs: 0 }), RangeError, SIZE_MESSAGE);
  });

  it("FS10 returns -0 as 0", () => {
    const result = toFileStamp({ size: -0, mtimeMs: 0, ctimeMs: 0 });
    expect(Object.is(result.size, 0)).toBe(true);
  });

  it("FS11 keeps a fractional mtimeMs exactly", () => {
    expect(toFileStamp({ size: 0, mtimeMs: 1765370000123.25, ctimeMs: 0 }).mtimeMs).toBe(
      1765370000123.25,
    );
  });

  it("FS12 accepts the extreme time bounds", () => {
    expect(toFileStamp({ size: 0, mtimeMs: -1, ctimeMs: 0 }).mtimeMs).toBe(-1);
    expect(toFileStamp({ size: 0, mtimeMs: 0, ctimeMs: 8640000000000000 }).ctimeMs).toBe(
      8640000000000000,
    );
    expect(toFileStamp({ size: 0, mtimeMs: -8640000000000000, ctimeMs: 0 }).mtimeMs).toBe(
      -8640000000000000,
    );
  });

  it("FS13 rejects times one past the bounds", () => {
    expectError(
      () => toFileStamp({ size: 0, mtimeMs: 8640000000000001, ctimeMs: 0 }),
      RangeError,
      MTIME_MESSAGE,
    );
    expectError(
      () => toFileStamp({ size: 0, mtimeMs: 0, ctimeMs: -8640000000000001 }),
      RangeError,
      CTIME_MESSAGE,
    );
  });

  it("FS14 rejects huge-magnitude times", () => {
    expectError(
      () => toFileStamp({ size: 0, mtimeMs: 1e20, ctimeMs: 0 }),
      RangeError,
      MTIME_MESSAGE,
    );
    expectError(
      () => toFileStamp({ size: 0, mtimeMs: -1e20, ctimeMs: 0 }),
      RangeError,
      MTIME_MESSAGE,
    );
  });

  it("FS15 rejects non-finite times", () => {
    expectError(
      () => toFileStamp({ size: 0, mtimeMs: Number.NaN, ctimeMs: 0 }),
      RangeError,
      MTIME_MESSAGE,
    );
    expectError(
      () => toFileStamp({ size: 0, mtimeMs: Number.POSITIVE_INFINITY, ctimeMs: 0 }),
      RangeError,
      MTIME_MESSAGE,
    );
    expectError(
      () => toFileStamp({ size: 0, mtimeMs: 0, ctimeMs: Number.NaN }),
      RangeError,
      CTIME_MESSAGE,
    );
  });

  it("FS16 rejects a string time or a missing time", () => {
    expectError(
      () => toFileStamp({ size: 1, mtimeMs: "1", ctimeMs: 2 }),
      RangeError,
      MTIME_MESSAGE,
    );
    expectError(
      () => toFileStamp({ size: 1, mtimeMs: 2 }),
      RangeError,
      CTIME_MESSAGE,
    );
  });

  it("FS17 rejects a non-object input", () => {
    expectError(() => toFileStamp(null), RangeError, STAMP_MESSAGE);
    expectError(() => toFileStamp(undefined), RangeError, STAMP_MESSAGE);
    expectError(() => toFileStamp(5), RangeError, STAMP_MESSAGE);
  });

  it("FS18 returns exactly the three stamp keys and no others", () => {
    const result = toFileStamp({ size: 1, mtimeMs: 2, ctimeMs: 3, ino: 4, atimeMs: 5 });
    expect(Object.keys(result).sort()).toEqual(["ctimeMs", "mtimeMs", "size"]);
  });

  it("FS19 checks size before the times", () => {
    expectError(
      () => toFileStamp({ size: -1, mtimeMs: Number.NaN, ctimeMs: Number.NaN }),
      RangeError,
      SIZE_MESSAGE,
    );
  });

  it("FS20 stampToken(null) is absent", () => {
    expect(stampToken(null)).toBe("absent");
  });

  it("FS21 stampToken of a zero stamp", () => {
    expect(stampToken({ size: 0, mtimeMs: 0, ctimeMs: 0 })).toBe("0:0:0");
  });

  it("FS22 stampToken keeps large sizes and fractional times exact", () => {
    expect(
      stampToken({ size: 3000000000, mtimeMs: 1765370000123.25, ctimeMs: 1765370000999 }),
    ).toBe("3000000000:1765370000123.25:1765370000999");
  });

  it("FS23 stampToken writes -0 as 0", () => {
    expect(stampToken({ size: 5, mtimeMs: -0, ctimeMs: -1.5 })).toBe("5:0:-1.5");
  });

  it("FS24 stampToken validates its stamp", () => {
    expectError(
      () => stampToken({ size: 1e20, mtimeMs: 0, ctimeMs: 0 }),
      RangeError,
      SIZE_MESSAGE,
    );
  });

  it("FS25 versionOf joins salt and tokens in order with absent markers", () => {
    expect(versionOf("cc1", [A, null, B])).toBe(`cc1|${TOKEN_A}|absent|${TOKEN_B}`);
  });

  it("FS26 versionOf accepts an empty salt", () => {
    expect(versionOf("", [A])).toBe(`|${TOKEN_A}`);
  });

  it("FS27 versionOf does not sort", () => {
    expect(versionOf("s", [A, B])).not.toBe(versionOf("s", [B, A]));
  });

  it("FS28 rejects an invalid salt", () => {
    expectError(() => versionOf("a|b", [A]), RangeError, SALT_MESSAGE);
    expectError(() => versionOf("x".repeat(257), [A]), RangeError, SALT_MESSAGE);
    expectError(() => versionOf(5 as unknown as string, [A]), RangeError, SALT_MESSAGE);
  });

  it("FS29 accepts a salt of exactly 256 characters", () => {
    const salt = "x".repeat(256);
    expect(versionOf(salt, [B])).toBe(`${salt}|${TOKEN_B}`);
  });

  it("FS30 rejects an invalid stamps array", () => {
    expectError(() => versionOf("s", []), RangeError, STAMPS_MESSAGE);
    expectError(() => versionOf("s", [null]), RangeError, STAMPS_MESSAGE);
    expectError(
      () => versionOf("s", "A" as unknown as readonly (FileStamp | null)[]),
      RangeError,
      STAMPS_MESSAGE,
    );
  });

  it("FS31 accepts a trailing null and 10000 stamps", () => {
    const trailingNull = versionOf("s", [A, null]);
    expect(trailingNull).toBe(`s|${TOKEN_A}|absent`);
    const many = Array.from({ length: 10000 }, () => A);
    const tokens = Array.from({ length: 10000 }, () => TOKEN_A).join("|");
    expect(versionOf("s", many)).toBe(`s|${tokens}`);
  });

  it("FS32 rejects 10001 stamps", () => {
    const tooMany = Array.from({ length: 10001 }, () => A);
    expectError(() => versionOf("s", tooMany), RangeError, STAMPS_MESSAGE);
  });

  it("FS33 rejects an invalid stamp among the items", () => {
    expectError(
      () => versionOf("s", [A, { size: -1, mtimeMs: 0, ctimeMs: 0 }]),
      RangeError,
      SIZE_MESSAGE,
    );
  });

  it("FS34 isSettled when the window has fully passed", () => {
    expect(isSettled({ size: 1, mtimeMs: 997000, ctimeMs: 997000 }, 1000000, 3000)).toBe(true);
  });

  it("FS35 isSettled is false one millisecond short of the window", () => {
    expect(isSettled({ size: 1, mtimeMs: 997001, ctimeMs: 997001 }, 1000000, 3000)).toBe(false);
  });

  it("FS36 isSettled uses the newer of the two times", () => {
    expect(isSettled({ size: 1, mtimeMs: 990000, ctimeMs: 999999 }, 1000000, 3000)).toBe(false);
  });

  it("FS37 a future time is never settled", () => {
    const stamp = { size: 1, mtimeMs: 1005000, ctimeMs: 1005000 };
    expect(isSettled(stamp, 1000000, 3000)).toBe(false);
    expect(isSettled(stamp, 1000000, 0)).toBe(false);
  });

  it("FS38 isSettled with a zero window", () => {
    expect(isSettled({ size: 1, mtimeMs: 1000000, ctimeMs: 1000000 }, 1000000, 0)).toBe(true);
  });

  it("FS39 isSettled keeps fractional times exact", () => {
    expect(isSettled({ size: 1, mtimeMs: 997000.5, ctimeMs: 997000.5 }, 1000000, 3000)).toBe(false);
    expect(isSettled({ size: 1, mtimeMs: 996999.5, ctimeMs: 996999.5 }, 1000000, 3000)).toBe(true);
  });

  it("FS40 accepts the maximum settle window", () => {
    expect(isSettled({ size: 1, mtimeMs: 0, ctimeMs: 0 }, 86400000, 86400000)).toBe(true);
  });

  it("FS41 rejects an invalid settle window", () => {
    expectError(
      () => isSettled({ size: 1, mtimeMs: 0, ctimeMs: 0 }, 1000000, 86400001),
      RangeError,
      WINDOW_MESSAGE,
    );
    expectError(
      () => isSettled({ size: 1, mtimeMs: 0, ctimeMs: 0 }, 1000000, -1),
      RangeError,
      WINDOW_MESSAGE,
    );
    expectError(
      () => isSettled({ size: 1, mtimeMs: 0, ctimeMs: 0 }, 1000000, 1.5),
      RangeError,
      WINDOW_MESSAGE,
    );
    expectError(
      () => isSettled({ size: 1, mtimeMs: 0, ctimeMs: 0 }, 1000000, 1e20),
      RangeError,
      WINDOW_MESSAGE,
    );
    expectError(
      () => isSettled({ size: 1, mtimeMs: 0, ctimeMs: 0 }, 1000000, Number.NaN),
      RangeError,
      WINDOW_MESSAGE,
    );
  });

  it("FS42 rejects an invalid nowMs", () => {
    expectError(
      () => isSettled({ size: 1, mtimeMs: 0, ctimeMs: 0 }, Number.NaN, 3000),
      RangeError,
      NOW_MESSAGE,
    );
    expectError(
      () => isSettled({ size: 1, mtimeMs: 0, ctimeMs: 0 }, Number.POSITIVE_INFINITY, 3000),
      RangeError,
      NOW_MESSAGE,
    );
    expectError(
      () => isSettled({ size: 1, mtimeMs: 0, ctimeMs: 0 }, 1e20, 3000),
      RangeError,
      NOW_MESSAGE,
    );
    expectError(
      () => isSettled({ size: 1, mtimeMs: 0, ctimeMs: 0 }, -1e20, 3000),
      RangeError,
      NOW_MESSAGE,
    );
  });

  it("FS43 isSettled across the full time range", () => {
    expect(
      isSettled({ size: 1, mtimeMs: -8640000000000000, ctimeMs: -8640000000000000 }, 8640000000000000, 86400000),
    ).toBe(true);
  });

  it("FS44 isSettled checks the stamp before nowMs and windowMs", () => {
    expectError(
      () => isSettled({ size: 1.5, mtimeMs: 0, ctimeMs: 0 }, Number.NaN, -1),
      RangeError,
      SIZE_MESSAGE,
    );
  });
});