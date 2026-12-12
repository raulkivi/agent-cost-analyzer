// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AllowanceSettingsDialog } from "../allowance/AllowanceSettingsDialog.js";
import { knownAnswer } from "../../test-support/allowance-fixture.js";
import { declarationsOf } from "../../test-support/theme-css.js";

// Class contract with bundle.css (Form controls). Spec name -> app name:
// .field-label is the app's `.field > label`, and the spec's .select is the
// app's `select.input` (one rule for both); .field, .input, the invalid and
// disabled states keep their names. .search is not ported: no component
// renders a magnifier field yet.
describe("FormControls class contract", () => {
  it("renders a .field with a label above an .input", () => {
    const { container } = render(<AllowanceSettingsDialog answer={knownAnswer()} onSave={vi.fn()} onDone={vi.fn()} onClose={vi.fn()} />);
    const input = screen.getByLabelText(/AI Credits/i);
    expect(input).toHaveClass("input");
    expect(input.closest(".field")).not.toBeNull();
    expect(container.querySelector(".field > label")).not.toBeNull();
  });

  it(".input is --size-control high on the sunken ground with a strong square edge", () => {
    expect(declarationsOf(".input")).toMatchObject({
      "min-height": "var(--size-control, 28px)",
      padding: "0 var(--space-4)",
      background: "var(--color-surface-sunken)",
      border: "1px solid var(--color-border-strong)",
      "border-radius": "0",
      "min-width": "0",
    });
  });

  it("hover darkens the edge to the text role; focus draws the 2px focus ring", () => {
    expect(declarationsOf(".input:hover")).toMatchObject({ "border-color": "var(--color-text)" });
    expect(declarationsOf(".input:focus-visible")).toMatchObject({ outline: "2px solid var(--color-focus)", "outline-offset": "0" });
  });

  it("disabled is muted with a dashed edge; invalid doubles the danger edge", () => {
    expect(declarationsOf(".input:disabled")).toMatchObject({ color: "var(--color-text-muted)", "border-style": "dashed" });
    expect(declarationsOf('.input[aria-invalid="true"]')).toMatchObject({
      "border-color": "var(--color-danger-text)",
      "box-shadow": "inset 0 0 0 1px var(--color-danger-text)",
    });
    expect(declarationsOf(".input::placeholder")).toMatchObject({ color: "var(--color-text-muted)" });
  });

  it("labels are 12px/500 muted; error and hint are 11px/16px", () => {
    expect(declarationsOf(".field > label")).toMatchObject({ "font-weight": "500", "font-size": "12px", "line-height": "16px", color: "var(--color-text-muted)" });
    expect(declarationsOf(".field-error")).toMatchObject({ "font-size": "11px", "line-height": "16px", color: "var(--color-danger-text)" });
    expect(declarationsOf(".field-hint")).toMatchObject({ "font-size": "11px", "line-height": "16px", color: "var(--color-text-muted)" });
  });

  it("tints a native checkbox with the accent fill and keeps its row a 24px target", () => {
    expect(declarationsOf(".checkbox")).toMatchObject({ "min-height": "var(--size-target-min, 24px)" });
    expect(declarationsOf('input[type="checkbox"]')).toMatchObject({ "accent-color": "var(--color-accent-fill)" });
  });
});
