// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import { parseRules } from "../test-support/css-rules.js";
import { declarationsOf, themeCss } from "../test-support/theme-css.js";
import { SessionList } from "./SessionList.js";

// Class contract with components/SessionList in the design system (README and
// bundle.css). Spec name -> app name: .session-title is .session-row-title,
// .session-meta is .session-row-meta, the current row's aria-current="true" on
// the <li> is `.session-row--selected` on the <li> plus aria-current on its
// button, and the spec's `button` is `.session-card-button`. Owner decisions
// 2026-12-12: the per-row checkbox stays, and there are no day groups, so the
// spec's `.list-group` is not ported; the heading is the overline.
function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    id: "s1",
    mode: "analyze",
    title: "Add retry to the HTTP client",
    model: "gpt-4o",
    turns: [],
    turnCount: 8,
    costAiCredits: { known: true, value: 32.28 },
    usageDataAvailable: true,
    ...overrides,
  };
}

const sessions = [
  makeSession({ id: "a", title: "Add retry to the HTTP client" }),
  makeSession({ id: "b", title: "Fix flaky price-book test", turnCount: 12, costAiCredits: { known: false, reason: "no usage" } }),
];

function renderList(overrides: Partial<Parameters<typeof SessionList>[0]> = {}) {
  return render(
    <SessionList mode="analyze" sessions={sessions} selectedSessionId="a" onSelect={vi.fn()} onToggleAdvice={vi.fn()} {...overrides} />,
  );
}

describe("SessionList markup", () => {
  it("a named list of rows, each a li holding the row button and the checkbox", () => {
    renderList();
    const list = screen.getByRole("list", { name: "Sessions" });
    expect(list).toHaveClass("session-list");
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row).toHaveClass("session-row");
      expect(row.querySelector(":scope > button.session-card-button")).not.toBeNull();
      expect(row.querySelector(":scope > .session-row-check input[type=checkbox]")).not.toBeNull();
    }
  });

  it("a row is a title line and a meta line, in that order", () => {
    renderList();
    const button = screen.getByRole("button", { name: "Add retry to the HTTP client" });
    const [title, meta] = [...button.children];
    expect(title).toHaveClass("session-row-title");
    expect(title).toHaveAttribute("title", "Add retry to the HTTP client");
    expect(meta).toHaveClass("session-row-meta");
  });

  it("only the current row has the --selected class and aria-current", () => {
    renderList();
    const rows = within(screen.getByRole("list", { name: "Sessions" })).getAllByRole("listitem");
    expect(rows[0]).toHaveClass("session-row--selected");
    expect(rows[1]).not.toHaveClass("session-row--selected");
    const current = screen.getAllByRole("button").filter((button) => button.getAttribute("aria-current") === "true");
    expect(current.map((button) => button.getAttribute("aria-label"))).toEqual(["Add retry to the HTTP client"]);
  });

  it("the heading is a named heading above the list, and no day group headings exist", () => {
    renderList();
    expect(screen.getByRole("heading", { name: "Sessions" })).toHaveClass("session-list-heading");
    expect(screen.queryByText(/^(Today|Yesterday)$/)).toBeNull();
    expect(document.querySelector(".list-group")).toBeNull();
  });
});

describe("SessionList accessibility", () => {
  it("names the list, the search and the checkbox in both modes", () => {
    const { rerender } = renderList();
    expect(screen.getByRole("list", { name: "Sessions" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Search sessions" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Select Add retry to the HTTP client for advice" })).toBeInTheDocument();
    rerender(<SessionList mode="learn" sessions={sessions} selectedSessionId={null} onSelect={vi.fn()} />);
    expect(screen.getByRole("list", { name: "Scenarios" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Scenarios" })).toBeInTheDocument();
  });

  it("a session whose cost is unknown says so in text, never 0 or an empty cell", () => {
    renderList();
    const meta = screen.getByRole("button", { name: "Fix flaky price-book test" }).querySelector(".session-row-meta")!;
    expect(meta.textContent).toContain("12 turns");
    expect(meta.textContent).toContain("cost unknown");
    expect(meta.textContent).not.toMatch(/\b0(\.00)?\b.*AI Credits/);
  });

  it("a known cost is shown with its unit", () => {
    renderList();
    const meta = screen.getByRole("button", { name: "Add retry to the HTTP client" }).querySelector(".session-row-meta")!;
    expect(meta.textContent).toContain("32.28 AI Credits");
    expect(meta.textContent).not.toContain("cost unknown");
  });

  it("Learn scenarios carry no cost, so they do not say 'cost unknown'", () => {
    renderList({ mode: "learn" });
    expect(screen.queryByText(/cost unknown/)).toBeNull();
  });

  it("keeps today's keyboard order: row button, then its checkbox, then the next row", async () => {
    renderList({ selectedSessionId: null });
    const user = userEvent.setup();
    await user.tab(); // search
    await user.tab();
    expect(screen.getByRole("button", { name: "Add retry to the HTTP client" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("checkbox", { name: "Select Add retry to the HTTP client for advice" })).toHaveFocus();
  });

  it("the checkbox still toggles the advice selection without selecting the row", async () => {
    const onToggleAdvice = vi.fn();
    const onSelect = vi.fn();
    renderList({ onToggleAdvice, onSelect });
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Fix flaky price-book test for advice" }));
    expect(onToggleAdvice).toHaveBeenCalledWith(sessions[1]);
    expect(onSelect).not.toHaveBeenCalled();
  });
});

const rules = parseRules(themeCss);
const valueOf = (selector: string, property: string): string | undefined =>
  rules.filter((rule) => rule.selectors.includes(selector)).flatMap((rule) => rule.declarations).filter(([name]) => name === property).at(-1)?.[1];

describe("session list rules in theme.css", () => {
  it("the current row is the accent tint plus a 2px inset accent rule on the leading edge", () => {
    expect(declarationsOf(".session-row--selected")).toMatchObject({
      background: "var(--color-accent-tint)",
      "box-shadow": "inset 2px 0 0 var(--color-accent)",
    });
    expect(valueOf(".session-row--selected:hover", "background")).toBe("var(--color-accent-tint)");
  });

  it("a hovered row takes the tint and no rule, so the current row stays distinguishable", () => {
    expect(declarationsOf(".session-row:hover")).toEqual({ background: "var(--color-accent-tint)" });
  });

  it("rows are separated by the divider", () => {
    expect(declarationsOf(".session-row")["border-bottom"]).toBe("1px solid var(--color-border-hairline)");
  });

  it("the heading is the overline: 11px, 600, 0.08em, uppercase", () => {
    expect(declarationsOf(".session-list-heading")).toMatchObject({ "font-weight": "600" });
    expect(valueOf("html[data-color-mode] .session-list-heading", "letter-spacing")).toBe("0.08em");
  });

  it("the title is 500 weight and the meta line is the muted caption", () => {
    expect(declarationsOf(".session-row-title")).toMatchObject({ "font-weight": "500" });
    expect(declarationsOf(".session-row-meta")).toMatchObject({ "font-size": "11px", color: "var(--color-text-muted)" });
  });

  // Dense rows stay as tall as today's (the density budgets in e2e/specs/density.spec.ts):
  // the spec's 6px/8px padding and 16px meta line would add about 7px a row.
  it("Dense keeps today's row metrics", () => {
    expect(declarationsOf(".session-card-button")).toMatchObject({ padding: "var(--space-2) var(--space-3)" });
    expect(declarationsOf(".session-row-title")).toMatchObject({ "font-size": "13px", "line-height": "1.25" });
    expect(declarationsOf(".session-row-meta")["line-height"]).toBe("1.3");
  });

  it("Comfortable takes the spec's padding, gap and type", () => {
    expect(declarationsOf('html[data-density="comfortable"] .session-card-button')).toMatchObject({
      padding: "var(--space-4) var(--space-6)",
      gap: "var(--space-2)",
    });
    expect(declarationsOf('html[data-density="comfortable"] .session-row-meta')).toMatchObject({ "font-size": "12px", "line-height": "18px" });
  });

  it("the checkbox keeps room beside the text in Comfortable", () => {
    expect(declarationsOf('html[data-density="comfortable"] .session-card-button--with-check')["padding-right"]).toBe("26px");
  });

  it("the session rules read roles, not the old color names", () => {
    const sessionRules = rules.filter((rule) => rule.selectors.some((selector) => /\.session-(row|card-button)/.test(selector)));
    const text = sessionRules.flatMap((rule) => rule.declarations.map(([, value]) => value)).join(" ");
    expect(text).not.toMatch(/--color-(accent|neutral)-\d+|#[0-9a-f]{3,8}|color-mix/i);
  });
});

describe("the webview stylesheet", () => {
  const vscodeCss = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../theme-vscode.css"), "utf-8");
  // --color-accent is the button color there: black in High Contrast, and under 3:1 on the tint in two themes.
  it.each(["vscode-light", "vscode-dark", "vscode-high-contrast"])("draws the current row's rule in the link color in %s", (bodyClass) => {
    for (const state of ["", ":hover"]) {
      const rule = parseRules(vscodeCss).find((candidate) => candidate.selectors.includes(`body.${bodyClass} .session-row--selected${state}`));
      expect(rule?.declarations.find(([name]) => name === "box-shadow")?.[1]).toBe("inset 2px 0 0 var(--color-accent-text)");
    }
  });
});
