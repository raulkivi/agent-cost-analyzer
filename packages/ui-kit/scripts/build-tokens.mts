// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Writes src/tokens/tokens.css from src/tokens/tokens.json.
//   npm run tokens:build   rewrite the file
//   npm run tokens:check   exit 1 and name the file when it is out of date
// Run by Node's own TypeScript support, so no extra runner is installed.
import console from "node:console";
import { fileURLToPath } from "node:url";
import process from "node:process";
import { syncTokensCss } from "../src/tokens/sync-tokens-css.ts";

const dir = fileURLToPath(new URL("../src/tokens/", import.meta.url));
const repoPath = "packages/ui-kit/src/tokens/tokens.css";

if (process.argv.includes("--check")) {
  if (!syncTokensCss(dir, "check").isCurrent) {
    console.error(`${repoPath} is out of date (run \`npm run tokens:build --workspace=packages/ui-kit\`)`);
    process.exit(1);
  }
  console.log("tokens.css is up to date.");
} else {
  syncTokensCss(dir, "write");
  console.log(`wrote ${repoPath}`);
}
