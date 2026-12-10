// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Turn } from "@agent-cost-analyzer/domain";
import { VendorDifferencesCard, hasCacheEvent } from "../../components/learn/VendorDifferencesCard.js";
import type { VendorComparison } from "./use-vendor-comparison.js";

// Under the selected turn's explanation (the session pane's `turnNote` slot):
// how the vendors differ on a turn with a cache event. Nothing otherwise.
export function VendorDifferences({ turn, vendors }: { turn: Turn; vendors: VendorComparison }) {
  if (!hasCacheEvent(turn)) return null;
  return <VendorDifferencesCard comparison={vendors.load.comparison} turnIndex={turn.index} profiles={vendors.profiles} />;
}
