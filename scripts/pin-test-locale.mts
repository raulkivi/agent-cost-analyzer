// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// The app formats numbers and dates in the system locale, so its tests would
// otherwise depend on the machine's. Node reads the locale from LC_ALL / LANG
// once, at process start, so setting the variables inside a worker is too
// late. A vitest config runs in the main process before it forks workers,
// which inherit the environment: each package's vitest config calls this.
import process from "node:process";

export const TEST_LOCALE = "en_US.UTF-8";

export function pinTestLocale(): void {
  process.env.LC_ALL = TEST_LOCALE;
  process.env.LANG = TEST_LOCALE;
  delete process.env.LANGUAGE;
}
