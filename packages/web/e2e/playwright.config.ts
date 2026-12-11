// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { defineConfig } from "@playwright/test";

// Phase 15 step 15.9 (docs/plans/cost-by-repository-and-project.md §12.4):
// the standalone app's usage-scenario suite. Each test starts the real
// server and the web build (packages/web/dist) over its own seeded fixture
// home and a fixed clock (support/app-fixture.ts). Headless Chromium from
// the Playwright already pinned for the UI check. No retries (§12.4.3): a
// flaky scenario is fixed, not re-run.
//   npm run build --workspace=packages/web && npm run test:e2e --workspace=packages/web
// CI installs the Chromium this Playwright expects; a machine with another
// pre-installed build can point at it (as the UI check honours too).
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

// The specs that run under Paper and High contrast as well: the axe checks of
// the main screens, and the computed styles of the five key screens.
const MODE_SPECS = [/computed-styles\.spec\.ts/, /mode-screens-a11y\.spec\.ts/, /overview-a11y\.spec\.ts/];

export default defineConfig<{ themeChoice: string | null }>({
  testDir: "./specs",
  outputDir: "./out",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  // Phase 17 L4: every spec runs under both OS colour schemes. The standalone
  // app's Auto mode follows prefers-color-scheme, so the dark project covers
  // the dark ledger and the light project the light one. color-mode.spec.ts
  // emulates the scheme itself, so it runs once, in the light project.
  //
  // Ledger v2 phase 5 step 5a adds Paper and High contrast. "paper" stores the
  // Paper choice before the page loads; "contrast" leaves the choice on Auto
  // and emulates prefers-contrast: more, so it also covers Auto's resolution.
  // They run the checks that show a color: the computed-style snapshot and the
  // axe specs (contrast included). The rest of the suite checks behavior that
  // does not depend on the color mode and already runs twice.
  projects: [
    { name: "light", use: { colorScheme: "light" } },
    { name: "dark", use: { colorScheme: "dark" }, testIgnore: /color-mode\.spec\.ts/ },
    { name: "paper", use: { colorScheme: "light", themeChoice: "paper" }, testMatch: MODE_SPECS },
    { name: "contrast", use: { colorScheme: "light", contrast: "more" }, testMatch: MODE_SPECS },
  ],
  use: {
    // The app follows the browser locale; the specs expect en-US figures whatever the machine's.
    locale: "en-US",
    browserName: "chromium",
    headless: true,
    viewport: { width: 1440, height: 900 },
    screenshot: "only-on-failure",
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
});
