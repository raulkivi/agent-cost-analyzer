// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Layout } from "../lib/layout.js";
import { SessionPane, SessionTurns, useSessionTurnsView } from "../features/session-turns/index.js";
import { memoryViewStateStorage } from "../state/view-state-storage.js";
import { COST_FIXTURE_NOW, sampleCostComparison, sampleCostSeries } from "../test-support/cost-fixture.js";
import { renderFeature } from "../test-support/feature-harness.js";
import { SESSION_TITLE, session } from "../test-support/session-turns-expectations.js";
import { AssumptionsPopover } from "./learn/AssumptionsPopover.js";
import { CompareTab } from "./insights/CompareTab.js";

// The rules every SIDE drawer of the app follows. The Ledger v2 Drawer spec
// says modal; the owner decided otherwise on 2026-12-12 (the turn view is used
// by stepping through turns with the details open): a named region, no
// aria-modal, no backdrop, no focus trap, and the page behind stays usable.
// Escape closes and focus goes back to the trigger. One table, so a new side
// drawer that skips one has to say why.
interface Case {
  name: string;
  drawerName: string | RegExp;
  // Renders the page and returns the control that opens the drawer.
  mount: () => Promise<HTMLElement>;
}

const ORDERS = { project: ["portal", "billing", "tools"], repository: ["github.com/acme/a", "github.com/acme/b"] };

async function mountTurns(layout: Layout) {
  const storage = memoryViewStateStorage();
  function Feature({ open }: { open: Parameters<Parameters<typeof renderFeature>[0]>[0] }) {
    const view = useSessionTurnsView(storage);
    const pane = <SessionPane session={open.session} vendorsTab={false} />;
    return <SessionTurns open={open} view={view} layout={layout} listColumn pane={pane} />;
  }
  renderFeature((open) => <Feature open={open} />, { hash: "#/analyze/session/s-turns", answers: { getSession: session } });
  await screen.findByRole("heading", { name: SESSION_TITLE });
}

function mountCompare() {
  render(
    <CompareTab
      selections={{}}
      possible={{ project: ["portal", "billing", "tools", "(no-project)"], repository: ORDERS.repository }}
      fieldLabel={(field) => field[0]!.toUpperCase() + field.slice(1)}
      orders={ORDERS}
      placeholders={{ project: "(no-project)", repository: "(unattributed)" }}
      basis="preferred"
      now={COST_FIXTURE_NOW}
      loadComparison={vi.fn().mockResolvedValue(sampleCostComparison())}
      loadSeries={vi.fn().mockResolvedValue(sampleCostSeries())}
      narrow
    />,
  );
}

const CASES: Case[] = [
  {
    name: "turn details at the medium layout",
    drawerName: /^Turn \d+ details$/,
    mount: async () => {
      await mountTurns("medium");
      return screen.getByRole("button", { name: "Details" });
    },
  },
  {
    name: "Compare row details",
    drawerName: "Customer portal",
    mount: async () => {
      mountCompare();
      return screen.findByRole("button", { name: "Details for Customer portal" });
    },
  },
];

describe.each(CASES)("side drawer: $name", ({ drawerName, mount }) => {
  async function open() {
    const user = userEvent.setup();
    const trigger = await mount();
    await user.click(trigger);
    const drawer = await screen.findByRole("region", { name: drawerName });
    return { user, trigger, drawer };
  }

  it("is a named region, not a modal dialog", async () => {
    const { drawer } = await open();
    expect(drawer).not.toHaveAttribute("aria-modal");
    expect(drawer).toHaveAccessibleName();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("has no backdrop element", async () => {
    const { drawer } = await open();
    expect(drawer.parentElement).not.toHaveClass("drawer-backdrop");
    expect(document.querySelector(".drawer-backdrop")).toBeNull();
  });

  it("takes focus when it opens, as before", async () => {
    const { drawer } = await open();
    await waitFor(() => expect(drawer).toContainElement(document.activeElement as HTMLElement));
  });

  it("does not trap Tab: focus can leave the drawer", async () => {
    const { user, drawer } = await open();
    let left = false;
    for (let press = 0; press < 80 && !left; press++) {
      await user.tab();
      left = !drawer.contains(document.activeElement);
    }
    expect(left).toBe(true);
  });

  it("closes on Escape and gives focus back to the trigger", async () => {
    const { user, trigger } = await open();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("region", { name: drawerName })).toBeNull());
    expect(trigger).toHaveFocus();
  });
});

// The reason for the deviation: the page behind an open drawer stays usable.
describe("the page behind an open side drawer", () => {
  it("turn details: clicking another turn row makes the drawer show that turn", async () => {
    const user = userEvent.setup();
    await mountTurns("medium");
    await user.click(screen.getByRole("button", { name: "Details" }));
    expect(await screen.findByRole("region", { name: "Turn 0 details" })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("row")[2]!);

    expect(await screen.findByRole("region", { name: "Turn 1 details" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Turn 0 details" })).toBeNull();
  });

  it("Compare: clicking another row's Details switches the drawer to that row", async () => {
    const user = userEvent.setup();
    mountCompare();
    await user.click(await screen.findByRole("button", { name: "Details for Customer portal" }));
    expect(screen.getByRole("region", { name: "Customer portal" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Details for Billing service" }));

    const drawer = screen.getByRole("region", { name: "Billing service" });
    expect(within(drawer).getByText(/Per session/)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Customer portal" })).toBeNull();
  });
});

// The inline placement stays as it was: a region the person can leave with
// Tab, with the page behind it still reachable.
describe("inline drawer", () => {
  it("the narrow turn details are a region, not modal, and Tab leaves it", async () => {
    const user = userEvent.setup();
    await mountTurns("narrow");
    await user.click(screen.getByRole("button", { name: "Details" }));

    const region = await screen.findByRole("region", { name: /^Turn \d+ details$/ });
    expect(region).not.toHaveAttribute("aria-modal");
    expect(region).toHaveClass("drawer--inline");
    let leftIt = false;
    for (let press = 0; press < 60 && !leftIt; press++) {
      await user.tab();
      leftIt = !region.contains(document.activeElement);
    }
    expect(leftIt).toBe(true);
  });

  it("the assumptions list is an inline drawer without a dialog role", async () => {
    const user = userEvent.setup();
    render(<AssumptionsPopover assumptions={[{ text: "A cache hit stays warm.", confidence: "high" }] as never} />);
    await user.click(screen.getByRole("button", { name: /assumption/ }));
    const panel = document.querySelector(".drawer--inline")!;
    expect(panel).not.toBeNull();
    expect(panel).not.toHaveAttribute("role", "dialog");
    expect(panel).not.toHaveAttribute("aria-modal");
  });
});
