// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Guards codeql.yml, which produces the required `Analyze (actions)` and
// `Analyze (javascript-typescript)` checks on every PR into main, Dependabot's
// included (ruleset 27004539, docs/plans/release-ui-gate.md G1). GitHub's
// default CodeQL setup did not run on Dependabot PRs, leaving them blocked.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { parse } from "yaml";

const path = new URL("../.github/workflows/codeql.yml", import.meta.url);
const workflow = existsSync(path) ? parse(readFileSync(path, "utf8")) : {};
const jobs = workflow.jobs ?? {};
const analyze = jobs.analyze ?? {};
const steps = analyze.steps ?? [];
const usesStep = (prefix) => steps.find((s) => s.uses?.startsWith(prefix));

test("the workflow file exists", () => {
  assert.ok(existsSync(path), ".github/workflows/codeql.yml is missing");
});

test("runs on every PR into main and on pushes to main, with no path or actor filter", () => {
  const on = workflow.on ?? {};
  assert.deepEqual(on.pull_request, { branches: ["main"] });
  assert.deepEqual(on.push, { branches: ["main"] });
  assert.ok(on.schedule?.length >= 1, "a weekly schedule keeps alerts fresh on an idle main");
  assert.equal(analyze.if, undefined, "a job-level if would skip the required checks");
});

test("one job whose matrix yields the two required check names and keeps default setup's languages", () => {
  assert.deepEqual(Object.keys(jobs), ["analyze"]);
  assert.equal(analyze.name, "Analyze (${{ matrix.language }})");
  // actions and javascript-typescript are required; python covers the demo scripts, as default setup did.
  assert.deepEqual(analyze.strategy?.matrix?.language, ["actions", "javascript-typescript", "python"]);
  assert.equal(analyze.strategy?.["fail-fast"], false);
});

test("least privilege: read-only by default, security-events write only on the job", () => {
  assert.deepEqual(workflow.permissions, { contents: "read" });
  assert.deepEqual(analyze.permissions, { actions: "read", contents: "read", "security-events": "write" });
});

test("checkout keeps no credentials", () => {
  assert.equal(usesStep("actions/checkout@")?.with?.["persist-credentials"], false);
});

test("init then analyze, no build, results under the default-setup categories", () => {
  const init = usesStep("github/codeql-action/init@");
  const run = usesStep("github/codeql-action/analyze@");
  assert.ok(init && run && steps.indexOf(init) < steps.indexOf(run));
  assert.equal(init.with?.languages, "${{ matrix.language }}");
  assert.equal(init.with?.["build-mode"], "none");
  assert.equal(run.with?.category, "/language:${{ matrix.language }}");
});

test("every action is pinned to a full commit SHA, codeql-action to the same one as scorecard.yml", () => {
  for (const step of steps.filter((s) => s.uses)) {
    assert.match(step.uses, /@[0-9a-f]{40}$/, `${step.uses} is not pinned to a SHA`);
  }
  const scorecard = readFileSync(new URL("../.github/workflows/scorecard.yml", import.meta.url), "utf8");
  const pinned = scorecard.match(/github\/codeql-action\/upload-sarif@([0-9a-f]{40})/)[1];
  for (const prefix of ["github/codeql-action/init@", "github/codeql-action/analyze@"]) {
    assert.equal(usesStep(prefix)?.uses.split("@")[1], pinned);
  }
});
