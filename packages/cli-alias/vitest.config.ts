// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The package has no `scripts` field (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/npm-package.md §4.2), so the root
// `test:cli-alias` script runs this config instead of a workspace test script.
import { configDefaults, defineConfig } from "vitest/config";
import { pinTestLocale } from "../../scripts/pin-test-locale.mts";

// Tests run under en-US whatever the machine's locale (scripts/pin-test-locale.mts).
pinTestLocale();

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "**/dist/**"],
  },
});
