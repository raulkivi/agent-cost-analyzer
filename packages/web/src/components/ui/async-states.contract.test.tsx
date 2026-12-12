// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AsyncView, SKELETON_DELAY_MS } from "./AsyncView.js";
import { declarationsOf, themeCss } from "../../test-support/theme-css.js";

// Class contract with bundle.css (EmptyState, LoadingState, error). Spec name ->
// app name: .state is .async-empty, .state-icon .async-empty-icon, .state-title
// .async-empty-title, .state-body .async-empty-body, .skeleton
// .async-skeleton-line, .skeleton-row .async-skeleton-row, .progress
// .async-progress and `.progress > span` .async-progress-bar. The error keeps
// the app's .async-error markup (the spec has no error state; Banner's error
// variant is the model for its colors).
const loading = () => render(<AsyncView status="loading" loadingText="Loading sessions…" skeleton="table" />);

describe("async states, markup", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("empty: a frame with a decorative glyph, a heading title and the help line", () => {
    const { container } = render(<AsyncView status="empty" loadingText="" empty={{ title: "No sessions yet", body: "Turn on logging." }} />);
    const frame = container.querySelector(".async-empty")!;
    expect(frame.querySelector("svg.async-empty-icon")).toHaveAttribute("aria-hidden", "true");
    expect(frame.querySelector("h4.async-empty-title")).toHaveTextContent("No sessions yet");
    expect(frame.querySelector(".async-empty-body")).toHaveTextContent("Turn on logging.");
    expect(screen.getByRole("heading", { name: "No sessions yet" })).toBeInTheDocument();
  });

  it("loading: a progress track, one skeleton line and the rows", () => {
    const { container } = loading();
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(container.querySelector(".async-skeleton > .async-progress > .async-progress-bar")).not.toBeNull();
    expect(container.querySelectorAll(".async-skeleton-blocks > .async-skeleton-line")).toHaveLength(1);
    expect(container.querySelectorAll(".async-skeleton-blocks > .async-skeleton-row")).toHaveLength(6);
  });

  it("error: an alert with an icon beside the text, never color alone", () => {
    const { container } = render(<AsyncView status="error" loadingText="" error={{ title: "Couldn't read the log", onRetry: () => {} }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't read the log");
    expect(container.querySelector(".async-error-message > .async-error-icon")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("async states, accessibility", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const busy = (container: HTMLElement) => container.querySelector("[aria-busy='true']");

  it("sets aria-busy on the wrapper for the whole load, before and after the skeleton", () => {
    const { container } = loading();
    expect(busy(container)).not.toBeNull();
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(busy(container)).not.toBeNull();
    expect(busy(container)).toContainElement(screen.getByTestId("async-skeleton"));
  });

  it("removes aria-busy when the load ends", () => {
    const { container, rerender } = loading();
    rerender(<AsyncView status="ready" loadingText="Loading sessions…">done</AsyncView>);
    expect(container.querySelector("[aria-busy]")).toBeNull();
  });

  it("names the progress bar after the work", () => {
    loading();
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(screen.getByRole("progressbar", { name: "Loading sessions…" })).toBeInTheDocument();
  });
});

// The wrapper adds no box, so the 23 views that put AsyncView inside a grid or
// flex parent keep their layout.
describe("async states, styles", () => {
  it(".async-view adds no box", () => {
    expect(declarationsOf(".async-view")).toMatchObject({ display: "contents" });
  });

  it(".async-empty is the spec's dashed frame, left-aligned", () => {
    expect(declarationsOf(".async-empty")).toMatchObject({
      display: "flex",
      "flex-direction": "column",
      "align-items": "flex-start",
      gap: "var(--space-4)",
      padding: "var(--space-16) var(--space-12)",
      border: "1px dashed var(--color-border-strong)",
      "max-width": "560px",
    });
  });

  it("sets the glyph at 24px muted, the title at 600 15px/20px and the help line muted", () => {
    expect(declarationsOf(".async-empty-icon")).toMatchObject({ width: "24px", height: "24px", color: "var(--color-text-muted)" });
    expect(declarationsOf(".async-empty-title")).toMatchObject({ font: "600 15px/20px var(--font-body)", margin: "0", color: "var(--color-text)" });
    expect(declarationsOf(".async-empty-body")).toMatchObject({ color: "var(--color-text-muted)", "max-width": "var(--size-measure)" });
  });

  it("draws the skeleton on --color-surface-sunken, a row at --size-row", () => {
    expect(declarationsOf(".async-skeleton-line")).toMatchObject({ height: "12px", background: "var(--color-surface-sunken)" });
    expect(declarationsOf(".async-skeleton-row")).toMatchObject({ height: "var(--size-row)", background: "var(--color-surface-sunken)" });
  });

  it("puts the 2px accent bar on a --color-surface-sunken track", () => {
    expect(declarationsOf(".async-progress")).toMatchObject({ height: "2px", background: "var(--color-surface-sunken)" });
    expect(declarationsOf(".async-progress-bar")).toMatchObject({ width: "40%", background: "var(--color-accent)" });
  });

  it("takes the error's colors from roles", () => {
    expect(declarationsOf(".async-error-message")).toMatchObject({
      background: "var(--color-danger-tint)",
      border: "1px solid var(--color-danger-text)",
      color: "var(--color-text)",
    });
    expect(declarationsOf(".async-error-icon")).toMatchObject({ color: "var(--color-danger-text)" });
  });

  it("names no pre-role color in the async and empty-state rules", () => {
    const rules = [...themeCss.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}@]+)\{([^{}]*)\}/g)]
      .filter((rule) => /\.(async-(?!view)|empty-state)/.test(rule[1]!))
      .map((rule) => rule[2]!);
    expect(rules.length).toBeGreaterThan(10);
    expect(rules.join("\n")).not.toMatch(/--color-(neutral|accent-\d|divider)/);
  });
});

describe("async states, reduced motion", () => {
  // Everything outside @media (prefers-reduced-motion: no-preference) blocks.
  const withoutMotionBlocks = themeCss.replace(/@media \(prefers-reduced-motion: no-preference\) \{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  const motionBlock = /@media \(prefers-reduced-motion: no-preference\) \{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/.exec(themeCss)?.[1] ?? "";

  it("animates the bar only where the user allows motion", () => {
    expect(motionBlock).toMatch(/\.async-progress-bar\s*\{[^}]*animation:/);
    expect(withoutMotionBlocks).not.toMatch(/\.async-progress-bar\s*\{[^}]*animation:/);
  });

  it("never animates the skeleton (no shimmer sweep)", () => {
    expect(themeCss).not.toMatch(/\.async-skeleton[^{]*\{[^}]*animation/);
    for (const selector of [".async-skeleton", ".async-skeleton-line", ".async-skeleton-row", ".async-skeleton-card"]) {
      expect(declarationsOf(selector)).not.toHaveProperty("animation");
    }
  });

  it("keeps the global reduce rule as a backstop", () => {
    expect(themeCss).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[^}]*animation: none !important/);
  });
});
