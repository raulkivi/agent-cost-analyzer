// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SegmentedControl } from "./SegmentedControl.js";
import { declarationsOf } from "../../test-support/theme-css.js";

// Class contract with bundle.css (Segmented control). The spec allows radio
// inputs inside a label or buttons with aria-pressed; the app uses radios, so
// the spec's .seg-opt[aria-pressed="true"] is the app's
// .seg-opt:has(input:checked), and "checked" is the state attribute asserted.
// The horizontal padding stays the app's (see theme.css): 12px does not fit
// the Analyze toolbar. The focus ring keeps the app's accent color: the global
// :focus-visible role belongs to the interaction-states step.
describe("SegmentedControl class contract", () => {
  it("renders .seg around .seg-opt radios and marks the chosen one checked", () => {
    const { container } = render(
      <SegmentedControl
        name="unit"
        label="Unit"
        value="usd"
        onChange={() => undefined}
        options={[
          { value: "credits", label: "AI Credits" },
          { value: "usd", label: "USD" },
        ]}
      />,
    );
    const group = screen.getByRole("radiogroup", { name: "Unit" });
    expect(group).toHaveClass("seg");
    expect(container.querySelectorAll(".seg > label.seg-opt")).toHaveLength(2);
    expect(screen.getByRole("radio", { name: "USD" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "AI Credits" })).not.toBeChecked();
  });

  it(".seg is one strong edge that wraps inside its container", () => {
    expect(declarationsOf(".seg")).toMatchObject({
      "border": "1px solid var(--color-border-strong)",
      "width": "fit-content",
      "max-width": "100%",
      "flex-wrap": "wrap",
      "align-self": "flex-start",
    });
  });

  it(".seg-opt uses the label style, a control-high target and hairline separators", () => {
    expect(declarationsOf(".seg-opt")).toMatchObject({
      "min-height": "calc(var(--size-control, 28px) - 2px)",
      "font-weight": "500",
      "font-size": "12px",
      "line-height": "16px",
      "color": "var(--color-text)",
    });
    expect(declarationsOf(".seg-opt + .seg-opt")).toMatchObject({ "border-left": "1px solid var(--color-border)" });
  });

  it("the checked option takes the accent fill and on-accent label; the others only hover to surface", () => {
    expect(declarationsOf(".seg-opt:has(input:checked)")).toMatchObject({
      background: "var(--color-accent-fill)",
      color: "var(--color-on-accent)",
    });
    expect(declarationsOf(".seg-opt:not(:has(input:checked)):hover")).toMatchObject({ background: "var(--color-surface)" });
  });
});
