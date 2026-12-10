// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { VendorsTab } from "../../components/learn/VendorsTab.js";
import type { VendorComparison } from "./use-vendor-comparison.js";

// The right column's Vendors tab (the session turns feature's `vendors`
// slot): the scenario on each vendor's models, or why there is none yet.
export function VendorsPanel({ vendors }: { vendors: VendorComparison }) {
  const { load } = vendors;
  if (load.status === "ready" && load.comparison) {
    return (
      <VendorsTab
        comparison={load.comparison}
        profiles={vendors.profiles}
        extraModelIds={vendors.extraModelIds}
        onAddModel={vendors.add}
        onRemoveModel={vendors.remove}
      />
    );
  }
  return (
    <p className="text-muted text-sm" role={load.status === "error" ? "alert" : "status"}>
      {load.status === "error" ? `Couldn't compare vendors: ${load.error}` : "Comparing vendors…"}
    </p>
  );
}
