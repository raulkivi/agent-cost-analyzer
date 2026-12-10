// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { bandLayout } from "./band.js";
import type { ScaleKit } from "./contract.js";
import { thinLabels } from "./labels.js";
import { linearScale } from "./linear.js";
import { niceDomain, ticks } from "./ticks.js";

// The default kit of every layout: the bounds-checked scale modules of
// docs/plans/ledger-v2/charts-core.md §6, composed behind the ScaleKit
// contract. A layout takes another kit only in tests.
export const scaleKit: ScaleKit = { linearScale, niceDomain, ticks, bandLayout, thinLabels };
