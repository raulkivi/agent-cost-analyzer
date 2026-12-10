// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";

// A removed pinTestLocale() call in vitest.config.ts fails here, not as scattered
// figure mismatches on a machine with another system locale.
describe("test locale", () => {
  it("runs the tests under en-US whatever the machine's locale", () => {
    expect(new Intl.NumberFormat().resolvedOptions().locale).toBe("en-US");
    expect((1234567).toLocaleString()).toBe("1,234,567");
  });
});
