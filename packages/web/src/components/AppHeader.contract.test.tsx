// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { declarationsOf, themeCss } from "../test-support/theme-css.js";
import { AppHeader } from "./AppHeader.js";

// Contract with components/AppHeader in the design system (README, preview.html,
// bundle.css). Owner decisions 2026-12-12: the header takes the brand glyph and
// the spec's spacing; it keeps the Display button, and the status text and the
// Learn/Analyze switch stay as they are. Spec name -> app name: .app-header is
// `.nav`, .app-brand is `.nav-brand-block`. Dense keeps today's padding and
// gaps (the 1500px Dense Dashboard budget), Comfortable takes the spec's.
function renderHeader() {
  return render(<AppHeader mode="analyze" onModeChange={vi.fn()} hasConfigWarnings={false} onConfigClick={vi.fn()} />);
}

describe("the brand glyph", () => {
  it("is an inline decorative SVG in the brand block, not the empty frame", () => {
    const { container } = renderHeader();
    const glyph = container.querySelector(".nav-brand-block > svg.nav-logo");
    expect(glyph).not.toBeNull();
    expect(glyph).toHaveAttribute("aria-hidden", "true");
    expect(glyph).toHaveAttribute("viewBox", "0 0 24 24");
    expect(glyph).not.toHaveAttribute("role");
    expect(container.querySelector(".nav-logo.blueprint")).toBeNull();
  });

  it("draws three rising bars on a baseline over a rounded square", () => {
    const { container } = renderHeader();
    const glyph = container.querySelector("svg.nav-logo")!;
    expect(glyph.querySelectorAll("rect")).toHaveLength(1);
    expect(glyph.querySelector("rect")).toHaveAttribute("rx", "5");
    expect(glyph.querySelectorAll("path")).toHaveLength(4);
  });

  it("fetches nothing and carries no colors of its own", () => {
    const { container } = renderHeader();
    const glyph = container.querySelector("svg.nav-logo")!;
    expect(container.querySelector("img, image, use, foreignObject")).toBeNull();
    expect(glyph.outerHTML).not.toMatch(/https?:|url\(|#[0-9a-f]{3,8}\b|rgb/i);
    for (const part of glyph.querySelectorAll("*")) {
      expect(part.getAttribute("fill") ?? "none").toMatch(/^(none|currentColor)$/);
      expect(part.getAttribute("stroke") ?? "none").toMatch(/^(none|currentColor)$/);
    }
  });

  it("takes its colors from roles in the stylesheet", () => {
    expect(declarationsOf(".nav-logo-ground")).toMatchObject({ fill: "var(--color-accent-fill)" });
    expect(declarationsOf(".nav-logo-bars")).toMatchObject({ stroke: "var(--color-on-accent)" });
  });

  it("stays 24px and does not shrink", () => {
    expect(declarationsOf(".nav-logo")).toMatchObject({ width: "24px", height: "24px", flex: "none" });
    expect(declarationsOf(".nav-logo")).not.toHaveProperty("background");
  });
});

describe("the header's spacing", () => {
  it("Dense keeps today's padding and gap", () => {
    expect(declarationsOf(".nav")).toMatchObject({ padding: "4px 8px", gap: "var(--space-4)" });
  });

  it("Comfortable takes the spec's: 8px 24px padding, 8px rows, 16px columns", () => {
    const comfortable = declarationsOf('html[data-density="comfortable"] .nav');
    expect(comfortable).toMatchObject({
      padding: "var(--space-4) var(--space-12)",
      "row-gap": "var(--space-4)",
      "column-gap": "var(--space-8)",
    });
  });

  it("the glyph sits 8px from the name, as in the spec", () => {
    expect(declarationsOf(".nav-brand-block")).toMatchObject({ gap: "var(--space-4)", "align-items": "center" });
  });

  it("has no hex colors of its own", () => {
    const rules = themeCss.match(/\.nav[^{]*\{[^}]*\}/g) ?? [];
    expect(rules.join("\n")).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });
});

describe("the server warning and the Display panel's server line (owner decision 2026-12-12)", () => {
  it("the warning is a danger-edged tag with the text on the tint, and takes no room while empty", () => {
    expect(declarationsOf(".server-warning")).toMatchObject({
      background: "var(--color-danger-tint)",
      color: "var(--color-text)",
      "box-shadow": "inset 0 0 0 1px var(--color-danger-text)",
    });
    expect(declarationsOf(".server-warning-icon")).toMatchObject({ color: "var(--color-danger-text)" });
    expect(declarationsOf(".app-status:empty")).toMatchObject({ position: "absolute" });
  });

  it("the panel line is muted, small, and set off by a hairline", () => {
    expect(declarationsOf(".display-menu-server")).toMatchObject({
      color: "var(--color-text-muted)",
      "font-size": "11px",
      "border-top": "1px solid var(--color-border)",
    });
  });

  it("renders the warning inside the header with a shape cue and no status text when ok", () => {
    const { container, rerender } = render(<AppHeader mode="analyze" onModeChange={vi.fn()} hasConfigWarnings={false} onConfigClick={vi.fn()} server={{ kind: "unreachable" }} />);
    expect(container.querySelector("header .app-status .server-warning svg[aria-hidden='true']")).not.toBeNull();
    rerender(<AppHeader mode="analyze" onModeChange={vi.fn()} hasConfigWarnings={false} onConfigClick={vi.fn()} server={{ kind: "reported", status: "ok", version: "1.0.0" }} />);
    expect(container.querySelector(".server-warning")).toBeNull();
  });
});
