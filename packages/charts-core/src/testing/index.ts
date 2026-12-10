// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// @agent-cost-analyzer/charts-core/testing: the renderer contract
// (docs/plans/ledger-v2/charts-core.md §5). Imported by tests only, never by
// the package's main entry. It holds no DOM and no test framework: the DOM is
// typed structurally and each check returns its violations.

export { checkBarsLayout, checkColumnsLayout } from "./columns-layout-contract.js";
export { checkLinesLayout } from "./lines-layout-contract.js";
export { checkPartitionLayout } from "./partition-layout-contract.js";
export { checkTimelineLayout } from "./timeline-layout-contract.js";
export { contractBarsModel, contractColumnsModel, contractLinesModel, contractPartitionModel, contractReferenceBarsModel, contractTimelineModel, contractFormat, contractStackedModel } from "./fixtures.js";
export { checkBarsRenderer, checkColumnsRenderer, checkLinesRenderer, checkPartitionRenderer, type BarsRendererContract, type ColumnsRendererContract, type LinesRendererContract, type PartitionRendererContract, type RendererContract, type ContractElement, type RenderedChart } from "./renderer-contract.js";
