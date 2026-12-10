// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { formatAmount } from "@agent-cost-analyzer/ui-kit/lib/cost/cost-format";
import { useMemo } from "react";
import type { CurrencyBlock } from "../../view-models/index.js";
import { WaterfallChart } from "../charts/waterfall-chart.js";
import { costChangeModel } from "./cost-change-model.js";
import "./cost-change.css";

// The cost-change view's waterfall: the chart core's model built at this
// caller and painted by the thin renderer. Increases and decreases always
// carry their written sign (color is never the only cue); cost-change.css
// gives them the host's danger and success.

export function CostChangeWaterfall({ block, ariaLabel }: { block: CurrencyBlock; ariaLabel: string }) {
  const model = useMemo(() => costChangeModel(block, ariaLabel), [block, ariaLabel]);
  return (
    <div className="cv-waterfall">
      <WaterfallChart model={model} format={(value) => formatAmount(value, block.currency)} />
      <div className="cv-key text-muted">
        <span>
          <i className="cv-swatch cv-swatch--total" aria-hidden="true" />
          period total
        </span>
        <span>
          <i className="cv-swatch cv-swatch--increase" aria-hidden="true" />
          raises cost
        </span>
        <span>
          <i className="cv-swatch cv-swatch--decrease" aria-hidden="true" />
          lowers cost
        </span>
        <span>the sign is always written</span>
      </div>
    </div>
  );
}
