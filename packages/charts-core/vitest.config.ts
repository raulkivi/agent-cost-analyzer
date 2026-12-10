// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { configDefaults, defineConfig } from "vitest/config";
import { pinTestLocale } from "../../scripts/pin-test-locale.mts";

// No DOM: the chart core is pure, so its tests run in plain node.
// Tests run under en-US whatever the machine's locale (scripts/pin-test-locale.mts).
pinTestLocale();

export default defineConfig({
  test: {
    environment: "node",
    // Property tests run many samples; the CI machine is about three times
    // slower than a developer PC, so the 5 s default is too tight a margin.
    testTimeout: 20000,
    include: ["src/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "**/dist/**"],
  },
});
