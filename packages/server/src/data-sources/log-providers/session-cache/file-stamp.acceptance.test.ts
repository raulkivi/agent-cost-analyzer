// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTLE_WINDOW_MS,
  MAX_ABS_TIME_MS,
  MAX_FILE_SIZE,
  MAX_SALT_LENGTH,
  MAX_SETTLE_WINDOW_MS,
  MAX_STAMPS,
  isSettled,
  stampToken,
  toFileStamp,
  versionOf,
  type FileStamp,
} from "./file-stamp.js";

const OBJECT_MSG = "stamp must be an object with size, mtimeMs and ctimeMs";
const SIZE_MSG = "size must be an integer from 0 to 9007199254740991";
const MTIME_MSG =
  "mtimeMs must be a finite number from -8640000000000000 to 8640000000000000";
const CTIME_MSG =
  "ctimeMs must be a finite number from -8640000000000000 to 8640000000000000";
const SALT_MSG = "salt must be a string of at most 256 characters without |";
const STAMPS_MSG =
  "stamps must be an array of 1 to 10000 items whose first item is not null";
const NOW_MSG =
  "nowMs must be a finite number from -8640000000000000 to 8640000000000000";
const WINDOW_MSG = "windowMs must be an integer from 0 to 86400000";

const A: FileStamp = {
  size: 10,
  mtimeMs: 1765370000123.25,
  ctimeMs: 1765370000999,
};
const B: FileStamp = { size: 20, mtimeMs: 5, ctimeMs: 6 };
const TOKEN_A = "10:1765370000123.25:1765370000999";
const TOKEN_B = "20:5:6";

function expectError(
  fn: () => unknown,
  type: ErrorConstructor,
  message: string,
): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(type);
  expect(caught instanceof Error ? caught.message : undefined).toBe(message);
}

function expectRange(fn: () => unknown, message: string): void {
  expectError(fn, RangeError, message);
}

function raw(overrides: Record<string, unknown> = {}): unknown {
  return { size: 1, mtimeMs: 2, ctimeMs: 3, ...overrides };
}

function stamp(mtimeMs: number, ctimeMs: number): FileStamp {
  return { size: 1, mtimeMs, ctimeMs };
}

function asStamp(value: unknown): FileStamp {
  return value as FileStamp;
}

function asStamps(value: unknown): readonly (FileStamp | null)[] {
  return value as readonly (FileStamp | null)[];
}

describe("constants (9.5)", () => {
  it("exports the documented values", () => {
    expect(MAX_FILE_SIZE).toBe(9007199254740991);
    expect(MAX_ABS_TIME_MS).toBe(8640000000000000);
    expect(MAX_SETTLE_WINDOW_MS).toBe(86400000);
    expect(DEFAULT_SETTLE_WINDOW_MS).toBe(3000);
    expect(MAX_SALT_LENGTH).toBe(256);
    expect(MAX_STAMPS).toBe(10000);
  });
});

describe("toFileStamp", () => {
  it("FS1 accepts all zeros", () => {
    expect(toFileStamp({ size: 0, mtimeMs: 0, ctimeMs: 0 })).toEqual({
      size: 0,
      mtimeMs: 0,
      ctimeMs: 0,
    });
  });

  it("returns a new object, not the input", () => {
    const input = { size: 1, mtimeMs: 2, ctimeMs: 3 };
    const result = toFileStamp(input);
    expect(result).not.toBe(input);
    expect(result).toEqual(input);
  });

  it.each([2147483648, 4294967296])(
    "FS2 keeps size %s above 32 bits unchanged",
    (size) => {
      expect(toFileStamp(raw({ size })).size).toBe(size);
    },
  );

  it("FS3 accepts size 9007199254740991", () => {
    expect(toFileStamp(raw({ size: 9007199254740991 })).size).toBe(
      9007199254740991,
    );
  });

  it("FS4 rejects size 9007199254740992 with the size message", () => {
    expectRange(() => toFileStamp(raw({ size: 9007199254740992 })), SIZE_MSG);
  });

  it.each([
    ["FS5", 1e20],
    ["FS5", -1e20],
    ["FS6", -1],
    ["FS7", 1.5],
    ["FS7", 0.5],
    ["FS8", Number.NaN],
    ["FS8", Number.POSITIVE_INFINITY],
    ["FS8", Number.NEGATIVE_INFINITY],
    ["FS9", "10"],
    ["FS9", 10n],
    ["9.4 no coercion", null],
    ["9.4 no coercion", undefined],
    ["9.4 no coercion", true],
  ])("%s rejects size %s with the size message", (_id, size) => {
    expectRange(() => toFileStamp(raw({ size })), SIZE_MSG);
  });

  it("rejects a missing size with the size message", () => {
    expectRange(() => toFileStamp({ mtimeMs: 2, ctimeMs: 3 }), SIZE_MSG);
  });

  it("FS10 returns size -0 as 0", () => {
    const result = toFileStamp(raw({ size: -0 }));
    expect(Object.is(result.size, 0)).toBe(true);
  });

  it("returns mtimeMs -0 and ctimeMs -0 as 0", () => {
    const result = toFileStamp(raw({ mtimeMs: -0, ctimeMs: -0 }));
    expect(Object.is(result.mtimeMs, 0)).toBe(true);
    expect(Object.is(result.ctimeMs, 0)).toBe(true);
  });

  it("FS11 keeps fractional mtimeMs exactly", () => {
    expect(toFileStamp(raw({ mtimeMs: 1765370000123.25 })).mtimeMs).toBe(
      1765370000123.25,
    );
  });

  it.each([0.1, -1234.5678, 0.5])("keeps fraction %s in both times", (x) => {
    const result = toFileStamp(raw({ mtimeMs: x, ctimeMs: x }));
    expect(result.mtimeMs).toBe(x);
    expect(result.ctimeMs).toBe(x);
  });

  it.each([
    ["mtimeMs", -1],
    ["ctimeMs", 8640000000000000],
    ["mtimeMs", -8640000000000000],
    ["mtimeMs", 8640000000000000],
    ["ctimeMs", -8640000000000000],
  ])("FS12 accepts %s %s", (field, value) => {
    const result = toFileStamp(raw({ [field]: value }));
    expect(result[field === "mtimeMs" ? "mtimeMs" : "ctimeMs"]).toBe(value);
  });

  it("FS13 rejects mtimeMs 8640000000000001 with the mtimeMs message", () => {
    expectRange(
      () => toFileStamp(raw({ mtimeMs: 8640000000000001 })),
      MTIME_MSG,
    );
  });

  it("FS13 rejects ctimeMs -8640000000000001 with the ctimeMs message", () => {
    expectRange(
      () => toFileStamp(raw({ ctimeMs: -8640000000000001 })),
      CTIME_MSG,
    );
  });

  it.each([
    ["FS14", "mtimeMs", 1e20],
    ["FS14", "mtimeMs", -1e20],
    ["FS14", "ctimeMs", 1e20],
    ["FS14", "ctimeMs", -1e20],
    ["FS15", "mtimeMs", Number.NaN],
    ["FS15", "mtimeMs", Number.POSITIVE_INFINITY],
    ["FS15", "mtimeMs", Number.NEGATIVE_INFINITY],
    ["FS15", "ctimeMs", Number.NaN],
    ["FS15", "ctimeMs", Number.POSITIVE_INFINITY],
    ["FS16", "mtimeMs", "1"],
    ["FS16", "ctimeMs", "1"],
    ["9.4 no coercion", "mtimeMs", 1n],
    ["9.4 no coercion", "mtimeMs", null],
    ["9.4 no coercion", "ctimeMs", undefined],
  ])("%s rejects %s %s with that field's message", (_id, field, value) => {
    expectRange(
      () => toFileStamp(raw({ [field]: value })),
      field === "mtimeMs" ? MTIME_MSG : CTIME_MSG,
    );
  });

  it("FS16 rejects a missing ctimeMs with the ctimeMs message", () => {
    expectRange(() => toFileStamp({ size: 1, mtimeMs: 2 }), CTIME_MSG);
  });

  it("rejects a missing mtimeMs with the mtimeMs message", () => {
    expectRange(() => toFileStamp({ size: 1, ctimeMs: 3 }), MTIME_MSG);
  });

  it.each([null, undefined, 5])(
    "FS17 rejects input %s with the object message",
    (input) => {
      expectRange(() => toFileStamp(input), OBJECT_MSG);
    },
  );

  it.each(["abc", true])("rejects primitive input %s", (input) => {
    expectRange(() => toFileStamp(input), OBJECT_MSG);
  });

  it("FS18 returns exactly the three keys", () => {
    const result = toFileStamp({
      size: 1,
      mtimeMs: 2,
      ctimeMs: 3,
      ino: 4,
      atimeMs: 5,
    });
    expect(Object.keys(result).sort()).toEqual(["ctimeMs", "mtimeMs", "size"]);
    expect(result).toEqual({ size: 1, mtimeMs: 2, ctimeMs: 3 });
  });

  it("FS19 checks size before the times", () => {
    expectRange(
      () => toFileStamp({ size: -1, mtimeMs: Number.NaN, ctimeMs: Number.NaN }),
      SIZE_MSG,
    );
  });

  it("checks mtimeMs before ctimeMs", () => {
    expectRange(
      () => toFileStamp({ size: 1, mtimeMs: Number.NaN, ctimeMs: Number.NaN }),
      MTIME_MSG,
    );
  });
});

describe("stampToken", () => {
  it("FS20 returns absent for null", () => {
    expect(stampToken(null)).toBe("absent");
  });

  it("FS21 formats zeros", () => {
    expect(stampToken({ size: 0, mtimeMs: 0, ctimeMs: 0 })).toBe("0:0:0");
  });

  it("FS22 formats a size above 32 bits and fractions", () => {
    expect(
      stampToken({
        size: 3000000000,
        mtimeMs: 1765370000123.25,
        ctimeMs: 1765370000999,
      }),
    ).toBe("3000000000:1765370000123.25:1765370000999");
  });

  it("FS23 writes -0 as 0", () => {
    expect(stampToken({ size: 5, mtimeMs: -0, ctimeMs: -1.5 })).toBe("5:0:-1.5");
  });

  it("formats the extreme valid values", () => {
    expect(
      stampToken({
        size: 9007199254740991,
        mtimeMs: -8640000000000000,
        ctimeMs: 8640000000000000,
      }),
    ).toBe("9007199254740991:-8640000000000000:8640000000000000");
  });

  it("formats the documented stamps A and B", () => {
    expect(stampToken(A)).toBe(TOKEN_A);
    expect(stampToken(B)).toBe(TOKEN_B);
  });

  it("FS24 rejects size 1e20", () => {
    expectRange(
      () => stampToken({ size: 1e20, mtimeMs: 0, ctimeMs: 0 }),
      SIZE_MSG,
    );
  });

  it.each([
    ["size", { size: -1, mtimeMs: 0, ctimeMs: 0 }, SIZE_MSG],
    ["size", { size: 1.5, mtimeMs: 0, ctimeMs: 0 }, SIZE_MSG],
    ["mtimeMs", { size: 1, mtimeMs: Number.NaN, ctimeMs: 0 }, MTIME_MSG],
    ["ctimeMs", { size: 1, mtimeMs: 0, ctimeMs: 1e20 }, CTIME_MSG],
    ["object", 5, OBJECT_MSG],
    ["object", undefined, OBJECT_MSG],
  ])("validates like toFileStamp: bad %s", (_name, input, message) => {
    expectRange(() => stampToken(asStamp(input)), message);
  });
});

describe("versionOf", () => {
  it("FS25 joins salt and tokens in order with absent for null", () => {
    expect(versionOf("cc1", [A, null, B])).toBe(
      "cc1|10:1765370000123.25:1765370000999|absent|20:5:6",
    );
  });

  it("FS26 accepts an empty salt", () => {
    expect(versionOf("", [A])).toBe("|10:1765370000123.25:1765370000999");
  });

  it("FS27 does not sort the stamps", () => {
    expect(versionOf("s", [A, B])).not.toBe(versionOf("s", [B, A]));
    expect(versionOf("s", [B, A])).toBe(`s|${TOKEN_B}|${TOKEN_A}`);
  });

  it("keeps consecutive and trailing nulls", () => {
    expect(versionOf("s", [A, null, null, B, null])).toBe(
      `s|${TOKEN_A}|absent|absent|${TOKEN_B}|absent`,
    );
  });

  it.each([
    ["FS28", "a|b"],
    ["FS28", "|"],
    ["FS28", "x".repeat(257)],
    ["FS28", 5],
    ["9.4 no coercion", null],
    ["9.4 no coercion", undefined],
    ["9.4 no coercion", ["a"]],
  ])("%s rejects salt %s with the salt message", (_id, salt) => {
    expectRange(() => versionOf(salt as string, [A]), SALT_MSG);
  });

  it("FS29 accepts a salt of 256 characters", () => {
    const salt = "x".repeat(256);
    expect(versionOf(salt, [A])).toBe(`${salt}|${TOKEN_A}`);
  });

  it.each([
    ["FS30", []],
    ["FS30", [null]],
    ["FS30", "A"],
    ["9.4", null],
    ["9.4", undefined],
    ["9.4", { length: 1, 0: A }],
    ["first item null", [null, A]],
  ])("%s rejects stamps %j with the stamps message", (_id, stamps) => {
    expectRange(() => versionOf("s", asStamps(stamps)), STAMPS_MSG);
  });

  it("FS31 accepts [A, null]", () => {
    expect(versionOf("s", [A, null])).toBe(`s|${TOKEN_A}|absent`);
  });

  it("FS31 accepts 10000 copies of A", () => {
    const result = versionOf("s", new Array<FileStamp>(10000).fill(A));
    expect(result).toBe(`s|${new Array<string>(10000).fill(TOKEN_A).join("|")}`);
  });

  it("FS32 rejects 10001 copies of A with the stamps message", () => {
    expectRange(
      () => versionOf("s", new Array<FileStamp>(10001).fill(A)),
      STAMPS_MSG,
    );
  });

  it("FS33 rejects an invalid stamp with the toFileStamp message", () => {
    expectRange(
      () => versionOf("s", [A, { size: -1, mtimeMs: 0, ctimeMs: 0 }]),
      SIZE_MSG,
    );
  });

  it("rejects a non-null garbage item with the object message", () => {
    expectRange(() => versionOf("s", asStamps([A, 5])), OBJECT_MSG);
    expectRange(() => versionOf("s", asStamps([A, undefined])), OBJECT_MSG);
  });

  it("reports the first invalid stamp in array order", () => {
    const badSize = { size: -1, mtimeMs: 0, ctimeMs: 0 };
    const badTime = { size: 1, mtimeMs: Number.NaN, ctimeMs: 0 };
    expectRange(() => versionOf("s", [A, badSize, badTime]), SIZE_MSG);
    expectRange(() => versionOf("s", [A, badTime, badSize]), MTIME_MSG);
  });

  it("checks salt before stamps", () => {
    expectRange(() => versionOf("a|b", []), SALT_MSG);
  });

  it("checks the stamps shape before each stamp", () => {
    const badSize = { size: -1, mtimeMs: 0, ctimeMs: 0 };
    expectRange(() => versionOf("s", asStamps([null, badSize])), STAMPS_MSG);
    expectRange(
      () => versionOf("s", new Array<unknown>(10001).fill(badSize) as FileStamp[]),
      STAMPS_MSG,
    );
  });
});

describe("isSettled", () => {
  it("FS34 is settled when the age equals the window", () => {
    expect(isSettled(stamp(997000, 997000), 1000000, 3000)).toBe(true);
  });

  it("FS35 is not settled one millisecond short", () => {
    expect(isSettled(stamp(997001, 997001), 1000000, 3000)).toBe(false);
  });

  it("FS36 counts the newer time (ctimeMs newer)", () => {
    expect(isSettled(stamp(990000, 999999), 1000000, 3000)).toBe(false);
  });

  it("counts the newer time (mtimeMs newer)", () => {
    expect(isSettled(stamp(999999, 990000), 1000000, 3000)).toBe(false);
  });

  it("is settled when both times are old enough", () => {
    expect(isSettled(stamp(990000, 996000), 1000000, 3000)).toBe(true);
  });

  it("FS37 never settles a future time", () => {
    expect(isSettled(stamp(1005000, 1005000), 1000000, 3000)).toBe(false);
    expect(isSettled(stamp(1005000, 1005000), 1000000, 0)).toBe(false);
  });

  it("FS38 settles at age 0 with window 0", () => {
    expect(isSettled(stamp(1000000, 1000000), 1000000, 0)).toBe(true);
  });

  it("FS39 compares fractional ages exactly", () => {
    expect(isSettled(stamp(997000.5, 997000.5), 1000000, 3000)).toBe(false);
    expect(isSettled(stamp(996999.5, 996999.5), 1000000, 3000)).toBe(true);
  });

  it("FS40 accepts windowMs 86400000", () => {
    expect(isSettled(stamp(0, 0), 86400000, 86400000)).toBe(true);
    expect(isSettled(stamp(1, 1), 86400000, 86400000)).toBe(false);
  });

  it("accepts windowMs 0 and -0", () => {
    expect(isSettled(stamp(5, 5), 5, 0)).toBe(true);
    expect(isSettled(stamp(5, 5), 5, -0)).toBe(true);
  });

  it.each([
    86400001,
    -1,
    1.5,
    1e20,
    -1e20,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    "3000",
    3000n,
    null,
    undefined,
  ])("FS41 rejects windowMs %s with the window message", (windowMs) => {
    expectRange(
      () => isSettled(stamp(0, 0), 1000, windowMs as number),
      WINDOW_MSG,
    );
  });

  it.each([
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    1e20,
    -1e20,
    8640000000000001,
    -8640000000000001,
    "5",
    5n,
    null,
    undefined,
  ])("FS42 rejects nowMs %s with the nowMs message", (nowMs) => {
    expectRange(() => isSettled(stamp(0, 0), nowMs as number, 1000), NOW_MSG);
  });

  it("FS43 accepts the extreme times", () => {
    expect(
      isSettled(
        stamp(-8640000000000000, -8640000000000000),
        8640000000000000,
        86400000,
      ),
    ).toBe(true);
  });

  it("accepts nowMs at the lower bound", () => {
    expect(
      isSettled(stamp(-8640000000000000, -8640000000000000), -8640000000000000, 0),
    ).toBe(true);
  });

  it("FS44 checks the stamp first", () => {
    expectRange(
      () => isSettled(asStamp({ size: 1.5, mtimeMs: 0, ctimeMs: 0 }), Number.NaN, -1),
      SIZE_MSG,
    );
  });

  it("checks nowMs before windowMs", () => {
    expectRange(() => isSettled(stamp(0, 0), Number.NaN, -1), NOW_MSG);
  });

  it.each([null, undefined, 5])(
    "rejects stamp %s with the object message",
    (value) => {
      expectRange(() => isSettled(asStamp(value), 0, 0), OBJECT_MSG);
    },
  );

  it("validates the stamp's times with the toFileStamp messages", () => {
    expectRange(
      () => isSettled(stamp(Number.NaN, 0), 0, 0),
      MTIME_MSG,
    );
    expectRange(() => isSettled(stamp(0, 1e20), 0, 0), CTIME_MSG);
  });
});

describe("properties", () => {
  const sizeArb = fc.maxSafeNat();
  const timeArb = fc.double({
    min: -8640000000000000,
    max: 8640000000000000,
    noNaN: true,
    noDefaultInfinity: true,
  });
  const stampArb = fc.record({
    size: sizeArb,
    mtimeMs: timeArb,
    ctimeMs: timeArb,
  });

  it("toFileStamp round-trips every valid stamp, normalizing -0", () => {
    fc.assert(
      fc.property(stampArb, (input) => {
        const result = toFileStamp({ ...input, extra: 1 });
        expect(Object.keys(result).sort()).toEqual([
          "ctimeMs",
          "mtimeMs",
          "size",
        ]);
        expect(result.size).toBe(input.size);
        expect(result.mtimeMs).toBe(input.mtimeMs === 0 ? 0 : input.mtimeMs);
        expect(result.ctimeMs).toBe(input.ctimeMs === 0 ? 0 : input.ctimeMs);
      }),
      { numRuns: 200 },
    );
  });

  it("toFileStamp rejects every non-integer size", () => {
    fc.assert(
      fc.property(
        fc.double({ noNaN: false }).filter((d) => !Number.isInteger(d)),
        (size) => {
          expectRange(() => toFileStamp(raw({ size })), SIZE_MSG);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("toFileStamp rejects every out-of-range or non-finite time", () => {
    fc.assert(
      fc.property(
        fc
          .double()
          .filter((d) => !Number.isFinite(d) || Math.abs(d) > 8640000000000000),
        (value) => {
          expectRange(() => toFileStamp(raw({ mtimeMs: value })), MTIME_MSG);
          expectRange(() => toFileStamp(raw({ ctimeMs: value })), CTIME_MSG);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("stampToken matches size:mtimeMs:ctimeMs", () => {
    fc.assert(
      fc.property(stampArb, (s) => {
        expect(stampToken(s)).toBe(`${s.size}:${s.mtimeMs}:${s.ctimeMs}`);
      }),
      { numRuns: 200 },
    );
  });

  it("versionOf is salt plus the tokens in order", () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 20 }).filter((s) => !s.includes("|")),
        stampArb,
        fc.array(fc.option(stampArb, { nil: null }), { maxLength: 8 }),
        (salt, first, rest) => {
          const all = [first, ...rest];
          const expected = `${salt}|${all.map((s) => stampToken(s)).join("|")}`;
          expect(versionOf(salt, all)).toBe(expected);
        },
      ),
      { numRuns: 150 },
    );
  });

  it("isSettled follows the age formula for integer times", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1_000_000_000_000, max: 1_000_000_000_000 }),
        fc.integer({ min: -1_000_000_000_000, max: 1_000_000_000_000 }),
        fc.integer({ min: -1_000_000_000_000, max: 1_000_000_000_000 }),
        fc.integer({ min: 0, max: 86400000 }),
        (m, c, now, windowMs) => {
          expect(isSettled(stamp(m, c), now, windowMs)).toBe(
            now - Math.max(m, c) >= windowMs,
          );
        },
      ),
      { numRuns: 300 },
    );
  });

  it("isSettled is monotonic in the window", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.integer({ min: 0, max: 86400000 }),
        fc.integer({ min: 0, max: 86400000 }),
        (age, w1, w2) => {
          const small = Math.min(w1, w2);
          const large = Math.max(w1, w2);
          const s = stamp(0, 0);
          if (isSettled(s, age, large)) {
            expect(isSettled(s, age, small)).toBe(true);
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
