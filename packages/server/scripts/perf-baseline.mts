// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0.3: times the server's Sessions list and dashboard calls
// over a generated fixture, cold (a new service per attempt) and warm (a
// repeat call on one service, task 6.2b), and prints a Markdown table, then
// one verdict table: the regression guards and the targets from
// perf-budgets.mts. It exits 0 unless the arguments or a run fail, or
// --enforce is given and a guard is missed or not measured, or a repeat (warm)
// call is not under its target. A first (cold) call over its target is
// reported and never fails. A budget for a size outside --sizes counts as not
// measured, so --enforce needs the default sizes.
//
//   npm run perf:baseline -- [--sizes 200x20,2000x20] [--attempts 3] \
//     [--seed 1] [--json <path>] [--enforce]
//
// When GITHUB_STEP_SUMMARY is set the tables are appended to it.
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  failureMessages,
  formatJudgement,
  formatReport,
  judgeCalls,
  judgementExitCode,
  parseBaselineArgs,
  runBaseline,
  toJson,
} from "./perf-baseline-lib.mjs";
import { COLD_TARGET_MS, REGRESSION_GUARD_MS, TARGET_MS } from "./perf-budgets.mjs";

async function main(): Promise<number> {
  let args;
  try {
    args = parseBaselineArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`perf-baseline: ${(error as Error).message}\n`);
    return 2;
  }

  const dir = mkdtempSync(path.join(tmpdir(), "perf-baseline-"));
  try {
    const results = await runBaseline({ dir, sizes: args.sizes, attempts: args.attempts, seed: args.seed });
    const rows = judgeCalls(results, { guard: REGRESSION_GUARD_MS, targets: TARGET_MS, coldTargets: COLD_TARGET_MS });
    const report = `${formatReport(results)}\n#### Verdicts\n\n${formatJudgement(rows)}`;
    process.stdout.write(`${report}\n`);
    const summaryPath = process.env.GITHUB_STEP_SUMMARY;
    if (summaryPath !== undefined && summaryPath !== "") {
      appendFileSync(summaryPath, `### Server performance baseline\n\n${report}\n`);
    }
    if (args.jsonPath !== undefined) {
      const json = toJson(results, { node: process.version, generatedAt: new Date().toISOString() });
      writeFileSync(args.jsonPath, `${JSON.stringify(json, null, 2)}\n`);
    }
    for (const message of failureMessages(rows)) process.stderr.write(`perf-baseline: ${message}\n`);
    return judgementExitCode(rows, args.enforce);
  } catch (error) {
    process.stderr.write(`perf-baseline: ${(error as Error).stack ?? String(error)}\n`);
    return 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

process.exitCode = await main();
