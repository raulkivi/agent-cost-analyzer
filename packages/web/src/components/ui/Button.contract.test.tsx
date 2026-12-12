// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render, screen } from "@testing-library/react";
import type { ConfigWarning } from "@agent-cost-analyzer/domain";
import { describe, expect, it } from "vitest";
import { AdviceExportTriggerBar } from "../AdviceExportTriggerBar.js";
import { ConfigWarningBanner } from "../ConfigWarningBanner.js";
import { declarationsOf } from "../../test-support/theme-css.js";

const warning: ConfigWarning = {
  code: "retention-too-low",
  severity: "required",
  settingId: "github.copilot.chat.agentDebugLog.fileLogging.maxRetainedSessionLogs",
  currentValue: 50,
  recommendedValue: 200,
  message: "Only the last 50 sessions' logs are retained on disk.",
  helpSteps: ["Raise the setting"],
};

// Class contract with docs/plans/ledger-v2/design-system/components/bundle.css
// (Button). Spec name -> app name: .btn -> .btn (the secondary kind is
// .btn.btn-secondary, which adds no rule of its own), .btn-primary, .btn-ghost
// and .btn-sm keep their names. The .is-hover/.is-active/.is-focus classes
// are preview-only and not ported.
describe("Button class contract", () => {
  it("renders .btn with .btn-primary and .btn-secondary kinds", () => {
    render(<AdviceExportTriggerBar count={2} onExport={() => undefined} />);
    expect(screen.getByRole("button", { name: "Export advice" })).toHaveClass("btn", "btn-primary");

    const { container } = render(<ConfigWarningBanner warnings={[warning]} onDismiss={() => undefined} onFixSetting={() => undefined} />);
    expect(container.querySelector("button.btn.btn-secondary")).not.toBeNull();
    expect(container.querySelector("button.btn.btn-ghost")).not.toBeNull();
  });

  it(".btn is a 1px strong-edged control of --size-control, sentence-weight 500", () => {
    const btn = declarationsOf(".btn");
    expect(btn["min-height"]).toBe("var(--size-control, 28px)");
    expect(btn["padding"]).toBe("0 var(--space-6)");
    expect(btn["font-weight"]).toBe("500");
    expect(btn["border"]).toBe("1px solid var(--color-border-strong)");
    expect(btn["border-radius"]).toBe("0");
    expect(btn["gap"]).toBe("var(--space-3)");
  });

  it("hover, active and disabled follow the spec (no opacity on disabled)", () => {
    expect(declarationsOf(".btn:hover")).toMatchObject({ background: "var(--color-surface)", "border-color": "var(--color-text)" });
    expect(declarationsOf(".btn:active")).toMatchObject({
      background: "var(--color-surface-sunken)",
      "border-color": "var(--color-text)",
      "box-shadow": "inset 0 2px 0 var(--color-border-strong)",
    });
    const disabled = declarationsOf(".btn:disabled");
    expect(disabled).toMatchObject({ color: "var(--color-text-muted)", background: "var(--color-surface-sunken)", border: "1px dashed var(--color-border-strong)", cursor: "not-allowed" });
    expect(disabled).not.toHaveProperty("opacity");
  });

  it("primary uses the accent fill roles and the on-accent label", () => {
    expect(declarationsOf(".btn-primary")).toMatchObject({
      background: "var(--color-accent-fill)",
      "border-color": "var(--color-accent-fill)",
      color: "var(--color-on-accent)",
    });
    expect(declarationsOf(".btn-primary:hover")).toMatchObject({ background: "var(--color-accent-fill-hover)", "border-color": "var(--color-accent-fill-hover)" });
    expect(declarationsOf(".btn-primary:active")).toMatchObject({ background: "var(--color-accent-fill-active)", "box-shadow": "none" });
  });

  it("ghost is accent text on a transparent edge with an accent-tint hover; small is a 24px target", () => {
    expect(declarationsOf(".btn-ghost")).toMatchObject({ "border-color": "transparent", color: "var(--color-accent-text)", padding: "0 var(--space-3)" });
    expect(declarationsOf(".btn-ghost:hover")).toMatchObject({ background: "var(--color-accent-tint)", "border-color": "transparent" });
    expect(declarationsOf(".btn-sm")).toMatchObject({ "min-height": "var(--size-target-min, 24px)", padding: "0 var(--space-4)", "font-size": "12px" });
  });

  it("sizes a button icon to --size-icon", () => {
    expect(declarationsOf(".btn svg")).toMatchObject({ width: "var(--size-icon, 16px)", height: "var(--size-icon, 16px)" });
  });
});
