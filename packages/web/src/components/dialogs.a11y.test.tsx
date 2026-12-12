// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "@agent-cost-analyzer/domain";
import * as mcpClient from "../api-client/mcp-setup.js";
import * as allowanceClient from "../api-client/monthly-allowance.js";
import { knownAnswer, notSetAnswer } from "../test-support/allowance-fixture.js";
import { mcpSetupResponse } from "../test-support/mcp-setup-fixture.js";
import { makeReplay } from "../test-support/replay-fixture.js";
import { sampleStatement } from "../test-support/statement-sample.js";
import { makeTurn } from "../test-support/turn-fixture.js";
import { AdviceExportDialog } from "./AdviceExportDialog.js";
import { MonthlyAllowance } from "./allowance/MonthlyAllowance.js";
import { BillingTab } from "./billing/BillingTab.js";
import { ConnectAgent } from "./mcp-setup/ConnectAgent.js";
import { ReplaySummaryPanel } from "./replay/ReplaySummaryPanel.js";

vi.mock("../api-client/mcp-setup.js", () => ({ fetchMcpSetup: vi.fn() }));
vi.mock("../api-client/monthly-allowance.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api-client/monthly-allowance.js")>()),
  getMonthlyAllowance: vi.fn(),
  setMonthlyAllowance: vi.fn(),
}));

// The rules every dialog of the app follows (Dialog README, vscode-extension.md
// §3.5): focus moves in on open, Tab stays inside, Escape closes, focus goes back
// to the trigger, and the modal has a name. One table, so a new dialog that skips
// one of them has to say why.
interface Case {
  name: string;
  dialogName: string | RegExp;
  // Renders the page and returns the control that opens the dialog.
  mount: () => Promise<HTMLElement>;
}

function Opener({ children }: { children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open it
      </button>
      {open && children(() => setOpen(false))}
    </>
  );
}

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

const NOW = new Date("2026-11-06T12:00:00.000Z");
const billing = (answer = { statement: sampleStatement(), canIssue: { ok: true as const }, issuedPeriods: [] }) =>
  render(
    <BillingTab
      projects={[{ id: "portal", name: "Customer portal" }]}
      selections={{ project: ["portal"] }}
      now={NOW}
      loadStatement={vi.fn().mockResolvedValue(answer)}
      issue={vi.fn()}
      onEditProjects={vi.fn()}
      copyToClipboard={vi.fn().mockResolvedValue(undefined)}
    />,
  );

const CASES: Case[] = [
  {
    name: "AdviceExportDialog",
    dialogName: "Export advice bundle",
    mount: async () => {
      render(<Opener>{(close) => <AdviceExportDialog sessions={[session]} open onClose={close} />}</Opener>);
      return screen.getByRole("button", { name: "Open it" });
    },
  },
  {
    name: "ConnectAgentDialog",
    dialogName: "Connect an agent",
    mount: async () => {
      render(<ConnectAgent />);
      return screen.getByRole("button", { name: "Connect an agent" });
    },
  },
  {
    name: "AllowanceDetailsDialog",
    dialogName: "Monthly allowance",
    mount: async () => {
      vi.mocked(allowanceClient.getMonthlyAllowance).mockResolvedValue(knownAnswer());
      render(<MonthlyAllowance narrow={false} />);
      return screen.findByRole("button", { name: /AI Credits this month/ });
    },
  },
  {
    name: "AllowanceSettingsDialog",
    dialogName: /allowance/i,
    mount: async () => {
      vi.mocked(allowanceClient.getMonthlyAllowance).mockResolvedValue(notSetAnswer());
      render(<MonthlyAllowance narrow={false} />);
      return screen.findByRole("button", { name: /Set monthly allowance/ });
    },
  },
  {
    name: "ReplaySummaryPanel",
    dialogName: /Refactor the price book loader/,
    mount: async () => {
      render(
        <Opener>
          {(close) => <ReplaySummaryPanel replay={makeReplay()} sessionTitle="Refactor the price book loader" vendorName="Anthropic" onClose={close} onPricingChange={vi.fn()} />}
        </Opener>,
      );
      return screen.getByRole("button", { name: "Open it" });
    },
  },
  {
    name: "BillingTab issue dialog",
    dialogName: /Issue the .* statement\?/,
    mount: async () => {
      billing();
      return screen.findByRole("button", { name: "Issue statement" });
    },
  },
  {
    name: "BillingTab export dialog",
    dialogName: /^Export/,
    mount: async () => {
      billing();
      return screen.findByRole("button", { name: "Export…" });
    },
  },
];

beforeEach(() => {
  vi.mocked(mcpClient.fetchMcpSetup).mockResolvedValue(mcpSetupResponse());
  window.localStorage.clear();
});

describe.each(CASES)("$name", ({ dialogName, mount }) => {
  async function open() {
    const user = userEvent.setup();
    const trigger = await mount();
    await user.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: dialogName });
    return { user, trigger, dialog };
  }

  it("is a modal dialog with an accessible name", async () => {
    const { dialog } = await open();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleName();
  });

  it("moves focus into the dialog when it opens", async () => {
    const { dialog } = await open();
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    expect(document.activeElement).not.toBe(document.body);
  });

  it("keeps Tab and Shift+Tab inside the dialog", async () => {
    const { user, dialog } = await open();
    for (let press = 0; press < 40; press++) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    for (let press = 0; press < 40; press++) {
      await user.tab({ shift: true });
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
  });

  it("closes on Escape and gives focus back to the trigger", async () => {
    const { user, trigger } = await open();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(trigger).toHaveFocus();
  });
});
