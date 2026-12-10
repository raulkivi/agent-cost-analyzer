// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// The savings feature's public entry: the only module of this folder that
// the shell imports (features/import-rule.test.ts). The shell composes it as
// a slot of the dashboard (the standalone app) or as a view of its own (the
// extension).
export { SavingsFeature, type SavingsFeatureProps } from "./SavingsFeature.js";
