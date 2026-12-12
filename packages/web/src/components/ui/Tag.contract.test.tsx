// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Tag } from "./Tag.js";
import { StatusTag } from "./StatusTag.js";
import { declarationsOf } from "../../test-support/theme-css.js";

// Class contract with bundle.css (Tag). Spec name -> app name: .tag-rust is
// .tag-accent-2 and .tag-code is .tag-mono; .tag, .tag-accent, .tag-neutral and
// .tag-outline keep their names. The status tag is the spec's outline tag with
// a .dot, and it keeps the app's .status-tag / .status-tag-dot names.
describe("Tag class contract", () => {
  it("renders .tag with one variant class", () => {
    render(<Tag variant="accent-2">price changed</Tag>);
    expect(screen.getByText("price changed")).toHaveClass("tag", "tag-accent-2");
  });

  it("renders the status tag with its dot", () => {
    const { container } = render(<StatusTag outcome={{ status: "error", failureCategory: "command-not-found", exitCode: 127 }} />);
    expect(container.querySelector(".status-tag > .status-tag-dot")).not.toBeNull();
  });

  it(".tag is a 12px/16px label with a radius-sm corner", () => {
    expect(declarationsOf(".tag")).toMatchObject({
      padding: "var(--space-1) var(--space-4)",
      "font-weight": "500",
      "font-size": "12px",
      "line-height": "16px",
      gap: "var(--space-2)",
      "white-space": "nowrap",
    });
  });

  it("keeps the text on --color-text on every tint (4.5:1)", () => {
    expect(declarationsOf(".tag-accent")).toMatchObject({ background: "var(--color-accent-tint)", color: "var(--color-text)" });
    expect(declarationsOf(".tag-accent-2")).toMatchObject({ background: "var(--color-rust-tint)", color: "var(--color-text)" });
    expect(declarationsOf(".tag-neutral")).toMatchObject({
      background: "var(--color-surface)",
      color: "var(--color-text)",
      "box-shadow": "inset 0 0 0 1px var(--color-border)",
    });
    expect(declarationsOf(".tag-outline")).toMatchObject({ border: "1px solid var(--color-border-strong)", color: "var(--color-text)" });
  });

  it("sets identifiers in mono at weight 400", () => {
    expect(declarationsOf(".tag-mono")).toMatchObject({ "font-family": "var(--font-mono)", "font-weight": "400" });
  });

  it("sizes the status dot to --size-dot", () => {
    expect(declarationsOf(".status-tag-dot")).toMatchObject({ width: "var(--size-dot, 8px)", height: "var(--size-dot, 8px)", "border-radius": "var(--radius-full, 999px)" });
  });
});
