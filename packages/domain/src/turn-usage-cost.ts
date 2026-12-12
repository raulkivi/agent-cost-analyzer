// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { unknownCost, type CostFigure, type TurnCostFigures } from "./cost-figure.js";
import type { TurnUsage } from "./turn-usage.js";

// Phase 15 step 15.6 (docs/plans/cost-by-repository-and-project.md §5): the
// figures a turn's usage records itself. Billed and reported come from the
// log; priced is what the API put on the usage (providers without AI Credits,
// step CS13). Each is unknown with a reason when missing, never 0
// (constraint 6). The server's pricer and the web app share these.

// What GitHub billed: Copilot's copilotUsageNanoAiu, already AI Credits in
// TurnUsage.costAiCredits (only Copilot providers record it as known).
export function billedFigure(usage: TurnUsage): CostFigure {
  const credits = usage.costAiCredits;
  if (!credits.known) return unknownCost(credits.reason);
  return { known: true, amount: credits.value, currency: "AI_CREDITS", basis: "billed", ...(credits.estimated ? { estimated: true } : {}) };
}

const NO_REPORTED_COST_REASON = "This provider logs no cost of its own.";

// What the agent priced itself: pi's Usage.cost.total, USD.
export function reportedFigure(usage: TurnUsage): CostFigure {
  const cost = usage.reportedCostUsd;
  if (cost === undefined) return unknownCost(NO_REPORTED_COST_REASON);
  if (!cost.known) return unknownCost(cost.reason);
  return { known: true, amount: cost.value, currency: "USD", basis: "reported" };
}

const NO_PRICED_COST_REASON = "No priced cost was recorded.";

// The three figures as a session from the API carries them.
export function usageCostFigures(usage: TurnUsage): TurnCostFigures {
  return {
    billed: billedFigure(usage),
    reported: reportedFigure(usage),
    priced: usage.pricedCost ?? unknownCost(NO_PRICED_COST_REASON),
  };
}
