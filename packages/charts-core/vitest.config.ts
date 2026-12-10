// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { configDefaults, defineConfig } from "vitest/config";

// No DOM: the chart core is pure, so its tests run in plain node.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "**/dist/**"],
  },
});
