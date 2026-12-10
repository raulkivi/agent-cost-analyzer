// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ProductFeatures, Session } from "@agent-cost-analyzer/domain";
import type { CenterView, Mode } from "../routes/shell-view.js";
import type { ShellNavigation } from "../routes/use-shell-navigation.js";
import { FALLBACK_FEATURES } from "./fallback-features.js";
import { ShellBody, type ShellBodyProps } from "./ShellBody.js";
import { shellLayoutFor } from "./shell-layout.js";
import type { AdviceSelection } from "./use-advice-selection.js";
import type { ListLoad } from "./use-shell-lists.js";

const session: Session = {
  id: "s1",
  mode: "analyze",
  title: "First session",
  model: "gpt-4o",
  turns: [],
  turnCount: 0,
  costAiCredits: { known: false, reason: "not extracted" },
  usageDataAvailable: false,
};

interface Setup {
  mode?: Mode;
  centerView?: CenterView;
  load?: ListLoad;
  features?: ProductFeatures;
  width?: number;
  hidden?: boolean;
  selected?: string[];
}

function renderBody({ mode = "analyze", centerView = "turns", load = { status: "ready", items: [session] }, features = FALLBACK_FEATURES, width, hidden = false, selected = [] }: Setup = {}) {
  const nav = { view: { mode, centerView }, openListItem: vi.fn(), setCenterView: vi.fn() } as unknown as ShellNavigation;
  const retry = vi.fn();
  const advice: AdviceSelection = {
    selected: new Set(selected),
    dialogOpen: false,
    toggle: vi.fn(),
    exportOne: vi.fn(),
    openDialog: vi.fn(),
    closeDialog: vi.fn(),
    clear: vi.fn(),
  };
  const props: ShellBodyProps = {
    shell: { nav, features, productProfile: null },
    frame: shellLayoutFor({ features, mode, centerView, width }),
    hidden,
    list: { load, retry },
    session: null,
    advice,
    copyToClipboard: vi.fn(),
    center: <section data-testid="center" />,
    pane: <aside data-testid="pane" />,
  };
  const view = render(<ShellBody {...props} />);
  return { ...view, nav, retry, advice };
}

describe("ShellBody", () => {
  it("lays out the list, the center and the right column in the grid", () => {
    const { container } = renderBody();
    const grid = container.querySelector(".app-grid") as HTMLElement;
    expect(grid.style.gridTemplateColumns).toBe("240px minmax(0, 1fr) 288px");
    expect(grid.querySelector(".list-column")).not.toBeNull();
    expect(screen.getByTestId("center")).toBeDefined();
    expect(screen.getByTestId("pane").parentElement!.style.display).toBe("");
  });

  it("opens a picked list item through the route", async () => {
    const { nav } = renderBody();
    await userEvent.setup().click(screen.getByText("First session"));
    expect(nav.openListItem).toHaveBeenCalledWith("s1");
  });

  it("keeps the right column out of medium widths, and hidden where the view hides it", () => {
    expect(renderBody({ width: 900 }).queryByTestId("pane")).toBeNull();
    const rollup = renderBody({ centerView: "rollup" });
    expect((rollup.getAllByTestId("pane").at(-1)!.parentElement as HTMLElement).style.display).toBe("none");
  });

  it("hides the list column for a full-width view, and leaves it out when the sidebar lists the sessions", () => {
    const dashboard = renderBody({ centerView: "dashboard" });
    expect((dashboard.container.querySelector(".list-column") as HTMLElement).style.display).toBe("none");
    const sidebar = renderBody({ features: { ...FALLBACK_FEATURES, sessionSidebar: true } });
    expect(sidebar.container.querySelector(".list-column")).toBeNull();
  });

  it("is hidden, not removed, while an inspector is open", () => {
    const { container } = renderBody({ hidden: true });
    expect((container.firstElementChild as HTMLElement).hidden).toBe(true);
    expect(container.querySelector(".app-grid")).not.toBeNull();
  });

  it("offers the dashboard in place of an empty Analyze list", async () => {
    const { container, nav } = renderBody({ load: { status: "ready", items: [] } });
    expect(container.querySelector(".app-grid")).toBeNull();
    expect(screen.getByText("No Copilot Chat sessions found yet")).toBeDefined();
    await userEvent.setup().click(screen.getByRole("button", { name: "Open the dashboard across all providers" }));
    expect(nav.setCenterView).toHaveBeenCalledWith("dashboard");
  });

  it("names the dashboard without providers where the product has one, and offers nothing in Learn", () => {
    renderBody({ load: { status: "ready", items: [] }, features: { ...FALLBACK_FEATURES, crossProviderInsights: false } });
    expect(screen.getByRole("button", { name: "Open the dashboard" })).toBeDefined();
    const learn = renderBody({ mode: "learn", load: { status: "ready", items: [] } });
    expect(within(learn.container).getByText("No bundled Learn scenarios found")).toBeDefined();
    expect(within(learn.container).queryAllByRole("button")).toHaveLength(0);
  });

  it("shows a full-width view even when the list is empty", () => {
    const { container } = renderBody({ centerView: "dashboard", load: { status: "ready", items: [] } });
    expect(container.querySelector(".app-grid")).not.toBeNull();
  });

  it("retries the mode's list after an error", async () => {
    const { retry } = renderBody({ mode: "learn", load: { status: "error", message: "status 500" } });
    expect(screen.getByText("Couldn't load the Learn scenarios")).toBeDefined();
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("counts the sessions selected for advice and opens the export", async () => {
    const { advice } = renderBody({ selected: ["s1"] });
    expect(screen.getByText("1 session selected for advice")).toBeDefined();
    await userEvent.setup().click(screen.getByRole("button", { name: /export/i }));
    expect(advice.openDialog).toHaveBeenCalledTimes(1);
  });
});
