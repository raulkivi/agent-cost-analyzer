// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { configDefaults, defineConfig } from "vitest/config";
import { pinTestLocale } from "../../scripts/pin-test-locale.mts";

// Tests run under en-US whatever the machine's locale (scripts/pin-test-locale.mts).
pinTestLocale();

export default defineConfig({
  test: {
    environment: "node",
    // vitest's default exclude only skips node_modules/.git, so a local
    // `tsc` build's dist/ (compiled .test.js alongside the .ts sources)
    // would otherwise be discovered and run a second time.
    exclude: [...configDefaults.exclude, "**/dist/**"],
  },
});
