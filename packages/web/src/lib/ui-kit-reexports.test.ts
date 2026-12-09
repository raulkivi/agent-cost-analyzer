// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";
import * as aiCreditsUsdKit from "@agent-cost-analyzer/ui-kit/lib/ai-credits-usd";
import * as formatAiCreditsKit from "@agent-cost-analyzer/ui-kit/lib/format-ai-credits";
import * as costFormatKit from "@agent-cost-analyzer/ui-kit/lib/cost/cost-format";
import * as aiCreditsUsd from "./ai-credits-usd.js";
import * as formatAiCredits from "./format-ai-credits.js";
import * as costFormat from "./cost/cost-format.js";
import * as tagKit from "@agent-cost-analyzer/ui-kit/ui/Tag";
import * as statTileKit from "@agent-cost-analyzer/ui-kit/ui/StatTile";
import * as segmentedControlKit from "@agent-cost-analyzer/ui-kit/ui/SegmentedControl";
import * as tag from "../components/ui/Tag.js";
import * as statTile from "../components/ui/StatTile.js";
import * as segmentedControl from "../components/ui/SegmentedControl.js";
import * as savingsViewKit from "@agent-cost-analyzer/ui-kit/lib/savings/savings-view";
import * as subagentPricedKit from "@agent-cost-analyzer/ui-kit/lib/subagent-priced";
import * as contrastKit from "@agent-cost-analyzer/ui-kit/lib/contrast";
import * as savingsView from "./savings/savings-view.js";
import * as subagentPriced from "./subagent-priced.js";
import * as contrast from "./contrast.js";

// Old web paths stay as re-exports until the feature split; the same function
// objects must come through, not copies.
const pairs: Array<[string, Record<string, unknown>, Record<string, unknown>]> = [
  ["ai-credits-usd", aiCreditsUsd, aiCreditsUsdKit],
  ["format-ai-credits", formatAiCredits, formatAiCreditsKit],
  ["cost/cost-format", costFormat, costFormatKit],
  ["components/ui/Tag", tag, tagKit],
  ["components/ui/StatTile", statTile, statTileKit],
  ["components/ui/SegmentedControl", segmentedControl, segmentedControlKit],
  ["savings/savings-view", savingsView, savingsViewKit],
  ["subagent-priced", subagentPriced, subagentPricedKit],
  ["contrast", contrast, contrastKit],
];

describe("web re-exports of ui-kit modules", () => {
  for (const [name, reexported, kit] of pairs) {
    it(`${name} re-exports the ui-kit exports unchanged`, () => {
      expect(Object.keys(kit).length).toBeGreaterThan(0);
      expect(Object.keys(reexported).sort()).toEqual(Object.keys(kit).sort());
      for (const key of Object.keys(kit)) expect(reexported[key], key).toBe(kit[key]);
    });
  }
});
