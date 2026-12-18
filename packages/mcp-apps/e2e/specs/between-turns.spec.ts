// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, inEachClaudeSet, test } from "../support/host-fixture.js";
import { sessionCost, turnSeries } from "../../src/view-models/fixtures.js";

// An Agent Host session whose background subagent runs kept working between
// turns: U1 says how many AI Credits its total holds that no turn does, with
// the data's own reason. The fixture home's Agent Host sessions have no such
// spend, so the fake host shows a canned get_session_cost result.

const ARGS = { sessionId: "7f3a9c2e", provider: "vscode" };
const REASON = "Background subagent runs kept working between turns; the session's running total counts their AI Credits, but no turn does.";

inEachClaudeSet(() => {
  test("U1: the note names the AI Credits between turns and the reason; without the field there is no note; axe clean", async ({ host }, info) => {
    const view = await host.showResult("get_session_cost", sessionCost({ betweenTurns: { aiCredits: 2, reason: REASON } }), { answers: { get_turn_series: turnSeries() }, args: ARGS });
    await expect(view.sessionCost.betweenTurnsNote()).toHaveText(`2.00 AI Credits between turns. ${REASON}`);
    expect(await view.axeViolations()).toEqual([]);

    // The owner's screenshot review: set BETWEEN_TURNS_SHOTS_DIR to save the view.
    const dir = process.env.BETWEEN_TURNS_SHOTS_DIR;
    if (dir !== undefined) {
      mkdirSync(dir, { recursive: true });
      await view.content.locator("body").screenshot({ path: path.join(dir, `mcp-session-cost-between-turns-${info.titlePath[1]}.png`) });
    }

    const plain = await host.showResult("get_session_cost", sessionCost());
    await expect(plain.sessionCost.betweenTurnsNote()).toHaveCount(0);
  });
});
