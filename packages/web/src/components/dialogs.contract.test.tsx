// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import * as allowanceClient from "../api-client/monthly-allowance.js";
import { knownAnswer, notSetAnswer } from "../test-support/allowance-fixture.js";
import { mcpSetupResponse } from "../test-support/mcp-setup-fixture.js";
import { makeReplay } from "../test-support/replay-fixture.js";
import { makeTurn } from "../test-support/turn-fixture.js";
import { declarationsOf, themeCss } from "../test-support/theme-css.js";
import { parseRules } from "../test-support/css-rules.js";
import { AdviceExportDialog } from "./AdviceExportDialog.js";
import { MonthlyAllowance } from "./allowance/MonthlyAllowance.js";
import { ConnectAgent } from "./mcp-setup/ConnectAgent.js";
import { ReplaySummaryPanel } from "./replay/ReplaySummaryPanel.js";

vi.mock("../api-client/mcp-setup.js", () => ({ fetchMcpSetup: vi.fn() }));
vi.mock("../api-client/monthly-allowance.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api-client/monthly-allowance.js")>()),
  getMonthlyAllowance: vi.fn(),
  setMonthlyAllowance: vi.fn(),
}));

// Class contract with bundle.css (Dialog). Spec name -> app name: the spec's
// .scrim is .dialog-backdrop (it is fixed over the page); .dialog, .dialog-title
// and .dialog-actions keep their names. The two wide dialogs (Connect an
// agent at its own 760px, the replay summary at 720px) add the app's .dialog--wide
// variant and keep their width, by owner decision 2026-12-12; every other dialog,
// the allowance details included (460px before), is the standard 480px.
const session: Session = {
  id: "s1",
  mode: "analyze",
  title: "Refactor auth module",
  model: "gpt-4o",
  turns: [makeTurn({ index: 0 })],
  turnCount: 1,
  costAiCredits: { known: true, value: 1.5 },
  usageDataAvailable: true,
};

describe("Dialog markup", () => {
  beforeEach(async () => {
    const mcp = await import("../api-client/mcp-setup.js");
    vi.mocked(mcp.fetchMcpSetup).mockResolvedValue(mcpSetupResponse());
    window.localStorage.clear();
  });

  it("standard dialog: backdrop > .dialog > title, body, actions, with no wide class", () => {
    render(<AdviceExportDialog sessions={[session]} open onClose={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.parentElement).toHaveClass("dialog-backdrop");
    expect(dialog).toHaveClass("dialog");
    expect(dialog).not.toHaveClass("dialog--wide");
    expect(dialog.querySelector(":scope > .dialog-title")).not.toBeNull();
    expect(dialog.querySelector(":scope > .dialog-body")).not.toBeNull();
    expect(dialog.lastElementChild).toHaveClass("dialog-actions");
  });

  it("sets no inline width: the 480px maximum comes from .dialog", () => {
    render(<AdviceExportDialog sessions={[session]} open onClose={vi.fn()} />);
    expect(screen.getByRole("dialog").getAttribute("style") ?? "").not.toMatch(/width/i);
  });

  it("the replay summary is wide and keeps title and actions", () => {
    render(<ReplaySummaryPanel replay={makeReplay()} sessionTitle="T" vendorName="Anthropic" onClose={vi.fn()} onPricingChange={vi.fn()} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveClass("dialog", "dialog--wide");
    expect(dialog.querySelector(".dialog-title")).not.toBeNull();
    expect(dialog.querySelector(":scope > .dialog-actions")).not.toBeNull();
  });

  it("Connect an agent is wide", async () => {
    render(<ConnectAgent />);
    await userEvent.click(screen.getByRole("button", { name: "Connect an agent" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveClass("dialog", "dialog--wide");
    expect(dialog.querySelector(".dialog-title")).not.toBeNull();
  });

  it("the allowance details and settings dialogs are standard", async () => {
    vi.mocked(allowanceClient.getMonthlyAllowance).mockResolvedValue(knownAnswer());
    const { unmount } = render(<MonthlyAllowance narrow={false} />);
    await userEvent.click(await screen.findByRole("button", { name: /AI Credits this month/ }));
    expect(screen.getByRole("dialog")).toHaveClass("dialog");
    expect(screen.getByRole("dialog")).not.toHaveClass("dialog--wide");
    unmount();

    vi.mocked(allowanceClient.getMonthlyAllowance).mockResolvedValue(notSetAnswer());
    render(<MonthlyAllowance narrow={false} />);
    await userEvent.click(await screen.findByRole("button", { name: /Set monthly allowance/ }));
    const settings = screen.getByRole("dialog");
    expect(settings).toHaveClass("dialog");
    expect(settings).not.toHaveClass("dialog--wide");
  });
});

describe("Dialog rules in theme.css", () => {
  it(".dialog-backdrop dims the page with --color-scrim", () => {
    expect(declarationsOf(".dialog-backdrop")).toMatchObject({ position: "fixed", background: "var(--color-scrim)" });
  });

  it(".dialog is the overlay ground with a strong edge and the overlay shadow, square", () => {
    expect(declarationsOf(".dialog")).toMatchObject({
      width: "min(480px, 100%)",
      display: "flex",
      "flex-direction": "column",
      gap: "var(--space-6)",
      padding: "var(--space-8)",
      background: "var(--color-surface-overlay)",
      border: "1px solid var(--color-border-strong)",
      "box-shadow": "var(--shadow-overlay)",
      "border-radius": "0",
    });
  });

  it(".dialog-title is 20px/26px at weight 600", () => {
    expect(declarationsOf(".dialog-title")).toMatchObject({ "font-size": "20px", "line-height": "26px", "font-weight": "600", margin: "0" });
  });

  it(".dialog-actions sit right with the spec's gap", () => {
    expect(declarationsOf(".dialog-actions")).toMatchObject({ display: "flex", "justify-content": "flex-end", gap: "var(--space-4)" });
  });

  it(".dialog--wide is 720px and Connect an agent keeps its own 760px", () => {
    expect(declarationsOf(".dialog--wide")).toMatchObject({ width: "min(720px, 100%)" });
    expect(declarationsOf(".mcp-dialog")).toMatchObject({ width: "min(760px, 100%)" });
  });

  it("no dialog rule overrides the title size or the padding of a single dialog", () => {
    for (const selector of [".allowance-dialog .dialog-title", ".mcp-dialog .dialog-title"]) expect(declarationsOf(selector)).not.toHaveProperty("font-size");
    expect(declarationsOf(".mcp-dialog")).not.toHaveProperty("padding");
    expect(declarationsOf(".allowance-dialog")).not.toHaveProperty("width");
    expect(declarationsOf(".allowance-dialog--settings")).not.toHaveProperty("width");
  });

  it("is never transparent, in any mode", () => {
    const grounds = parseRules(themeCss)
      .filter((rule) => rule.selectors.some((selector) => /(^|\s)\.dialog$/.test(selector)))
      .flatMap((rule) => rule.declarations.filter(([name]) => name === "background" || name === "background-color"));
    expect(grounds.length).toBeGreaterThan(0);
    for (const [, value] of grounds) expect(value).not.toMatch(/transparent|none|rgba?\(/);
  });

  it("takes the roomier padding in both densities", () => {
    const densityRules = parseRules(themeCss).filter((rule) => rule.selectors.some((selector) => selector.includes("data-density") && selector.includes(".dialog")));
    expect(densityRules).toEqual([]);
  });
});
