// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { judgeProbe, type Probe } from "../../../vscode-extension/scripts/ui-check/judge.mts";
import { PROBE_SCRIPT } from "../../../vscode-extension/scripts/ui-check/probe.mts";
import { expect, test, VSCODE_SETS } from "../support/host-fixture.js";
import { sessionCost } from "../../src/view-models/fixtures.js";
import type { McpHost } from "../support/mcp-host.js";

// Manual check 1.8, "charts still distinguishable", on the chat views in
// the four VS Code themes: the probe and judge of the extension's UI check
// (scripts/ui-check) run over each view's charts, with no Copilot and no
// cost. The real-Copilot gate runs the same judge on the same views; this
// catches a chart that fails it before a release does.

const OCTOBER = { since: "2026-10-01", until: "2026-10-31" };
const SESSION = { sessionId: "1c7604a0-1488-4b5d-880a-f80fd693475e", provider: "vscode" };
const PORTAL = "github.com/acme/portal-web";
const BILLING = "github.com/acme/billing";

const CLAUDE_CODE = "claude-code";
const REPLAY_MODEL = "gpt-6.1-sol";

// The fixture home's two-turn Claude Code session of 2026-10-05, which U12 replays.
async function replaySession(host: McpHost): Promise<{ sessionId: string; provider: string }> {
  const { sessions } = (await host.lookup("list_sessions", { provider: CLAUDE_CODE })) as { sessions: { id: string; startedAt?: string }[] };
  const found = sessions.find((session) => session.startedAt === "2026-10-05T09:00:00.000Z");
  expect(found, "the fixture home's 2026-10-05 session").toBeDefined();
  return { sessionId: found!.id, provider: CLAUDE_CODE };
}

// Every view the real-Copilot gate's two theme tests judge (copilot-views.e2e.ts, copilot-increment3-views.e2e.ts).
const VIEWS: { name: string; show: (host: McpHost) => ReturnType<McpHost["show"]> }[] = [
  { name: "U9 repository", show: (host) => host.show("get_repository_cost", { repository: PORTAL, since: "2026-08-09", until: "2026-11-06", bucket: "week" }) },
  { name: "U9 missing repository", show: (host) => host.show("get_repository_cost", { repository: "github.com/acme/no-such-repository" }) },
  { name: "U9 project", show: (host) => host.show("get_project_cost", { projectId: "portal" }) },
  { name: "U10 compare", show: (host) => host.show("compare_costs", { groupBy: "repository", ids: [PORTAL, BILLING], ...OCTOBER }) },
  { name: "U11 change", show: (host) => host.show("explain_cost_change", { groupBy: "project", id: "portal", periodA: { since: "2026-10-01", until: "2026-10-06" }, periodB: { since: "2026-10-07", until: "2026-10-31" } }) },
  { name: "U1 session", show: (host) => host.show("get_session_cost", SESSION) },
  // The fixture home's sessions log no system-prompt split: a canned one with three known components.
  {
    name: "U1 session with a system-prompt split",
    show: (host) => {
      const base = sessionCost();
      const components: { kind: "repo-instructions" | "tool-definitions" | "skill-manifest"; label: string; tokens: number }[] = [
        { kind: "repo-instructions", label: "Custom instructions", tokens: 3000 },
        { kind: "tool-definitions", label: "Tool definitions", tokens: 9000 },
        { kind: "skill-manifest", label: "Skills", tokens: 4000 },
      ];
      return host.showResult("get_session_cost", sessionCost({ contextOverhead: { ...base.contextOverhead!, systemPrompt: { tokens: 21_000, components } } }), { args: SESSION });
    },
  },
  { name: "U2 rollup", show: (host) => host.show("get_cost_rollup", OCTOBER) },
  { name: "U3 findings", show: (host) => host.show("list_findings", {}) },
  { name: "U4 audit rollup", show: (host) => host.show("get_audit_rollup", { provider: CLAUDE_CODE, ...OCTOBER }) },
  { name: "U4 session audit", show: async (host) => host.show("get_session_audit", await replaySession(host)) },
  { name: "U5 session picker", show: (host) => host.show("list_sessions", { provider: CLAUDE_CODE, ...OCTOBER }) },
  { name: "U12 compare", show: async (host) => host.show("compare_models_for_session", { ...(await replaySession(host)), models: [REPLAY_MODEL] }) },
  { name: "U12 replay", show: async (host) => host.show("replay_session", { ...(await replaySession(host)), model: REPLAY_MODEL }) },
  { name: "U13 price changes", show: (host) => host.show("get_price_changes", { since: "2026-09-01", until: "2026-10-31" }) },
];

for (const set of VSCODE_SETS) {
  test.describe(set.name, () => {
    test.use({ hostKind: "vscode", hostSet: set });

    test("every chart's marks reach 3:1 and neighboring series differ", async ({ host }) => {
      const findings: string[] = [];
      let marks = 0;
      for (const { name, show } of VIEWS) {
        const view = await show(host);
        await expect(view.content.locator("main.view-shell")).toBeVisible();
        const judged = await view.probeFindings();
        expect(judged.texts, `${name} has text to judge`).toBeGreaterThan(5);
        marks += judged.marks;
        findings.push(...judged.findings.map((finding) => `${name}: ${finding}`));
      }
      // Guards against a vacuous pass: the views have charts to judge.
      expect(marks).toBeGreaterThan(20);
      expect(findings).toEqual([]);
    });
  });
}

// The probe's reading of series, on small hand-written charts. A column or
// bar chart's [data-bar] is the bar's key (a day, a week, a turn), not a
// series: bars of one series share a color by design. Only the attributes
// that name a series (data-series, data-line, data-status, data-segment,
// data-step) make one, and those must still be told apart.
const SAME = "rgb(57, 135, 229)";
const OTHER = "rgb(255, 255, 255)";

function chart(body: string): string {
  return `<html><body style="background:#1f1f1f"><svg class="chart-svg" role="img" aria-label="Test chart" width="200" height="100">${body}</svg></body></html>`;
}
const rect = (attrs: string, fill: string, x = 0) => `<rect ${attrs} x="${x}" y="10" width="20" height="50" fill="${fill}"/>`;

test.describe("probe: series", () => {
  test("bars keyed by data-bar are one series, not one series each", async ({ page }) => {
    await page.setContent(chart(rect('data-bar="2026-11-11"', SAME) + rect('data-bar="2026-11-14"', SAME, 30)));
    const probe = (await page.evaluate(PROBE_SCRIPT)) as Probe;
    expect(probe.marks).toHaveLength(2);
    expect(judgeProbe(probe)).toEqual([]);
  });

  test("two data-segment series of the same color and no cue are still reported", async ({ page }) => {
    await page.setContent(chart(rect('data-segment="input"', SAME) + rect('data-segment="output"', SAME, 30)));
    expect(judgeProbe((await page.evaluate(PROBE_SCRIPT)) as Probe)).toEqual([
      expect.stringContaining("series not distinguishable: Test chart input / output"),
    ]);
  });

  test("two data-series bars of the same color (replay measured and simulated) are still reported", async ({ page }) => {
    await page.setContent(chart(rect('data-series="measured" data-bar="a"', SAME) + rect('data-series="simulated" data-bar="b"', SAME, 30)));
    expect(judgeProbe((await page.evaluate(PROBE_SCRIPT)) as Probe)).toEqual([
      expect.stringContaining("series not distinguishable: Test chart measured / simulated"),
    ]);
  });

  test("series 3:1 apart pass", async ({ page }) => {
    await page.setContent(chart(rect('data-segment="input"', SAME) + rect('data-segment="output"', OTHER, 30)));
    expect(judgeProbe((await page.evaluate(PROBE_SCRIPT)) as Probe)).toEqual([]);
  });

  test("a bar under 3:1 against its ground is still reported", async ({ page }) => {
    await page.setContent(chart(rect('data-bar="k"', "rgb(40, 40, 40)")));
    expect(judgeProbe((await page.evaluate(PROBE_SCRIPT)) as Probe)).toEqual([expect.stringContaining("chart mark contrast")]);
  });
});

// An open mark (U12's simulated diamonds) is filled with the ground and
// stroked in its series color: what shows is the stroke, so that is judged.

openMarks();
function openMarks(): void {
  const GROUND = "rgb(31, 31, 31)";
  const open = (fill: string, stroke: string, group = "data-series=\"simulated\"") =>
    `<html><body style="background:${GROUND}"><svg class="chart-svg" role="img" aria-label="Test chart" width="200" height="100"><g ${group}><path d="M20 10l10 10-10 10-10-10z" fill="${fill}" stroke="${stroke}" stroke-width="1.3"/></g></svg></body></html>`;

  test.describe("probe: open marks", () => {
    test("a diamond filled with the ground and stroked in a visible color is a marker judged by its stroke, and passes", async ({ page }) => {
      await page.setContent(open(GROUND, SAME));
      const probe = (await page.evaluate(PROBE_SCRIPT)) as Probe;
      expect(probe.marks!.map((mark) => [mark.kind, mark.paint])).toEqual([["marker", SAME]]);
      expect(judgeProbe(probe)).toEqual([]);
    });

    test("the same holds for a series-less open mark and for a transparent fill", async ({ page }) => {
      await page.setContent(open(GROUND, SAME, ""));
      expect(judgeProbe((await page.evaluate(PROBE_SCRIPT)) as Probe)).toEqual([]);
      await page.setContent(open("none", SAME));
      expect(judgeProbe((await page.evaluate(PROBE_SCRIPT)) as Probe)).toEqual([]);
    });

    test("an open mark whose stroke is under 3:1 is still reported", async ({ page }) => {
      await page.setContent(open(GROUND, "rgb(40, 40, 40)"));
      expect(judgeProbe((await page.evaluate(PROBE_SCRIPT)) as Probe)).toEqual([expect.stringContaining("chart mark contrast")]);
    });

    test("a filled mark that is invisible (fill is the ground, no stroke) is still reported", async ({ page }) => {
      await page.setContent(open(GROUND, "none"));
      expect(judgeProbe((await page.evaluate(PROBE_SCRIPT)) as Probe)).toEqual([expect.stringContaining("chart mark contrast 1.0:1")]);
    });

    test("a filled mark with a visible outline is still judged by its fill", async ({ page }) => {
      await page.setContent(open("rgb(80, 80, 80)", SAME));
      const probe = (await page.evaluate(PROBE_SCRIPT)) as Probe;
      expect(probe.marks!.map((mark) => mark.kind)).toEqual(["bar"]);
      expect(judgeProbe(probe)).toHaveLength(1);
    });

    test("measured and simulated of one color are told apart by a dash, and reported without one", async ({ page }) => {
      const line = (name: string, dash: string, y: number) => `<g data-series="${name}"><path d="M0 ${y}L50 ${y + 20}" fill="none" stroke="${SAME}" stroke-width="1.8" ${dash}/></g>`;
      await page.setContent(`<html><body style="background:${GROUND}"><svg class="chart-svg" role="img" aria-label="Test chart" width="200" height="100">${line("measured", "", 10)}${line("simulated", 'stroke-dasharray="5 3"', 40)}</svg></body></html>`);
      expect(judgeProbe((await page.evaluate(PROBE_SCRIPT)) as Probe)).toEqual([]);
      await page.setContent(`<html><body style="background:${GROUND}"><svg class="chart-svg" role="img" aria-label="Test chart" width="200" height="100">${line("measured", "", 10)}${line("simulated", "", 40)}</svg></body></html>`);
      expect(judgeProbe((await page.evaluate(PROBE_SCRIPT)) as Probe)).toEqual([expect.stringContaining("series not distinguishable: Test chart measured / simulated")]);
    });
  });
}
