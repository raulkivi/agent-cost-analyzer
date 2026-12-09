// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 0.3a: times the server's Sessions list and dashboard calls
// over a generated fixture and prints a Markdown table. Reports only; no
// budget is configured, so it exits 0 unless the arguments or a run fail.
//
//   npm run perf:baseline -- [--sizes 200x20,2000x20] [--attempts 3] \
//     [--seed 1] [--json <path>]
//
// When GITHUB_STEP_SUMMARY is set the table is appended to it.
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { evaluateBudgets, formatReport, parseBaselineArgs, runBaseline, toJson, type PerfBudgets } from "./perf-baseline-lib.mjs";

// 0.3b adds the agreed numbers here.
const BUDGETS: PerfBudgets = {};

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
    const report = formatReport(results);
    process.stdout.write(`${report}\n`);
    const summaryPath = process.env.GITHUB_STEP_SUMMARY;
    if (summaryPath !== undefined && summaryPath !== "") {
      appendFileSync(summaryPath, `### Server performance baseline (report only)\n\n${report}\n`);
    }
    if (args.jsonPath !== undefined) {
      const json = toJson(results, { node: process.version, generatedAt: new Date().toISOString() });
      writeFileSync(args.jsonPath, `${JSON.stringify(json, null, 2)}\n`);
    }
    const budgets = evaluateBudgets(results, BUDGETS);
    for (const result of budgets.results.filter((entry) => !entry.withinBudget)) {
      process.stderr.write(`perf-baseline: budget missed ${result.key}: ${result.actualMs ?? "not measured"} ms (budget ${result.budgetMs} ms)\n`);
    }
    return budgets.ok ? 0 : 1;
  } catch (error) {
    process.stderr.write(`perf-baseline: ${(error as Error).stack ?? String(error)}\n`);
    return 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

process.exitCode = await main();
