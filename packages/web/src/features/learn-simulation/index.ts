// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// The Learn simulation feature's public entry: the only module of this folder
// that the shell imports (features/import-rule.test.ts). The two hooks the
// shell calls (the model comes before the scenario is loaded, the comparison
// after), and one component per place of the session turns feature that the
// shell fills with them: the bar above the turns, the Vendors tab, the turn's
// vendor differences, and the sources below the table.
export { learnProfilesOf } from "./learn-simulation-model.js";
export { useSimulationModel, type SimulationModel, type SimulationModelOptions } from "./use-simulation-model.js";
export { useVendorComparison, type VendorComparison, type VendorComparisonOptions } from "./use-vendor-comparison.js";
export { SimulationBar } from "./SimulationBar.js";
export { VendorsPanel } from "./VendorsPanel.js";
export { VendorDifferences } from "./VendorDifferences.js";
export { SimulationSources } from "./SimulationSources.js";
