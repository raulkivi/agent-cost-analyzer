// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { axeViolations } from "../test-support/axe.js";
import { HOSTILE_LABEL, makeAuditRollup, makeSubagentRollup } from "../test-support/audit-fixture.js";
import { AuditRollupPanel } from "./AuditRollupPanel.js";

const NOW = new Date("2026-09-27T12:00:00.000Z");

function renderPanel(loadRollup = vi.fn().mockResolvedValue(makeAuditRollup())) {
  const onOpenSession = vi.fn();
  render(<AuditRollupPanel loadRollup={loadRollup} onOpenSession={onOpenSession} now={NOW} />);
  return { loadRollup, onOpenSession };
}

describe("AuditRollupPanel", () => {
  it("defaults to the last 30 days and shows headline tiles", async () => {
    const { loadRollup } = renderPanel();

    expect(await screen.findByRole("group", { name: "Sessions" })).toHaveTextContent("2");
    expect(loadRollup).toHaveBeenCalledWith({ since: "2026-08-28" }, expect.any(AbortSignal));
    expect(screen.getByRole("group", { name: "Failure rate" })).toHaveTextContent("40%");
    expect(screen.getByRole("group", { name: "Most failing program" })).toHaveTextContent("npm");
  });

  it("says how many Agent Host sessions are not included, since their tool calls are unknown", async () => {
    renderPanel(vi.fn().mockResolvedValue(makeAuditRollup({ sessionsWithUnknownToolCalls: 2 })));

    expect(await screen.findByRole("note")).toHaveTextContent("2 Agent Host sessions not included: no readable Copilot CLI event log.");
  });

  it("uses the singular for one Agent Host session", async () => {
    renderPanel(vi.fn().mockResolvedValue(makeAuditRollup({ sessionsWithUnknownToolCalls: 1 })));

    expect(await screen.findByRole("note")).toHaveTextContent("1 Agent Host session not included: no readable Copilot CLI event log.");
  });

  it("keeps the note when only Agent Host sessions are in range", async () => {
    renderPanel(
      vi.fn().mockResolvedValue(
        makeAuditRollup({ sessionCount: 0, sessionsWithUnknownToolCalls: 3, sessions: [], totals: { toolCalls: 0, succeeded: 0, failed: 0, interrupted: 0, denied: 0, unknown: 0 } }),
      ),
    );

    expect(await screen.findByText(/3 Agent Host sessions not included/)).toBeInTheDocument();
  });

  it("shows no note when every session's tool calls are known", async () => {
    renderPanel();
    await screen.findByRole("group", { name: "Sessions" });
    expect(screen.queryByText(/Agent Host session/)).not.toBeInTheDocument();
  });

  it("counts the tool calls that have no time under the per-day chart, instead of leaving them out silently", async () => {
    const rollup = makeAuditRollup();
    renderPanel(vi.fn().mockResolvedValue({ ...rollup, totals: { ...rollup.totals, toolCalls: 13 } }));

    expect(await screen.findByText("3 tool calls have no time, so they are not on any day above.")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "View as table" })[0]!);
    const table = screen.getByRole("table", { name: "Tool-call outcomes per day" });
    expect(within(table).getByRole("rowheader", { name: "Calls with no time" })).toBeInTheDocument();
    expect(within(table).getByText("3 tool calls have no time, so they are not on any day above.")).toBeInTheDocument();
  });

  it("says nothing about untimed calls when every call sits on a day", async () => {
    renderPanel();
    await screen.findByRole("group", { name: "Sessions" });
    expect(screen.queryByText(/have no time|has no time/)).not.toBeInTheDocument();
  });

  it("loads exactly once without an injected clock (regression: re-render loop)", async () => {
    const loadRollup = vi.fn().mockResolvedValue(makeAuditRollup());
    render(<AuditRollupPanel loadRollup={loadRollup} onOpenSession={vi.fn()} />);

    expect(await screen.findByRole("group", { name: "Sessions" })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(loadRollup).toHaveBeenCalledTimes(1);
  });

  it("reloads for another range preset", async () => {
    const { loadRollup } = renderPanel();
    await screen.findByRole("group", { name: "Sessions" });

    fireEvent.click(screen.getByLabelText("7 days"));
    await waitFor(() => expect(loadRollup).toHaveBeenLastCalledWith({ since: "2026-09-20" }, expect.any(AbortSignal)));

    fireEvent.click(screen.getByLabelText("All time"));
    await waitFor(() => expect(loadRollup).toHaveBeenLastCalledWith({}, expect.any(AbortSignal)));
  });

  it("charts outcomes per day", async () => {
    renderPanel();
    expect(await screen.findByRole("button", { name: "Day 09-27: 3 succeeded, 2 failed, 1 interrupted" })).toBeInTheDocument();
  });

  it("ranks the top failing commands with their category", async () => {
    renderPanel();

    const table = await screen.findByRole("table", { name: "Top failing commands" });
    const [first] = within(table).getAllByRole("row").slice(1);
    expect(first).toHaveTextContent("npm run build");
    expect(first).toHaveTextContent("Wrong directory");
    expect(first).toHaveTextContent("2");
  });

  // L6: at 360px the five-column Sessions table pushed the page 50-90px
  // wider than the viewport; each table scrolls inside its panel instead.
  it.each(["Sessions", "Top failing commands"])("keeps the %s table in a sideways-scrolling wrapper", async (name) => {
    renderPanel();
    const table = await screen.findByRole("table", { name });
    expect(table.parentElement).toHaveClass("table-scroll");
  });

  it("opens a session's audit from the sessions table", async () => {
    const { onOpenSession } = renderPanel();

    const table = await screen.findByRole("table", { name: "Sessions" });
    fireEvent.click(within(table).getByRole("button", { name: "Fix the build" }));

    expect(onOpenSession).toHaveBeenCalledWith("a");
  });

  it("never shows a 0% failure rate for a session whose outcomes are all unknown", async () => {
    renderPanel(
      vi.fn().mockResolvedValue(
        makeAuditRollup({ sessions: [{ sessionId: "v", title: "VS Code session", toolCalls: 5, failed: 0, unknown: 5 }] }),
      ),
    );
    const table = await screen.findByRole("table", { name: "Sessions" });
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent(/—$/);
  });

  it("shows an empty state when no session falls in the range", async () => {
    renderPanel(vi.fn().mockResolvedValue(makeAuditRollup({ sessionCount: 0, sessions: [], daily: [], failureRate: null })));
    expect(await screen.findByText("No sessions in this date range.")).toBeInTheDocument();
  });

  it("reports a load error", async () => {
    renderPanel(vi.fn().mockRejectedValue(new Error("offline")));
    expect(await screen.findByRole("alert")).toHaveTextContent("offline");
  });

  // §3.5 States (AsyncView).
  it("retries a failed load", async () => {
    const { loadRollup } = renderPanel(vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(makeAuditRollup()));

    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("group", { name: "Sessions" })).toHaveTextContent("2");
    expect(loadRollup).toHaveBeenCalledTimes(2);
  });

  it("offers all time as the empty range's next step", async () => {
    const { loadRollup } = renderPanel(
      vi.fn().mockResolvedValue(makeAuditRollup({ sessionCount: 0, sessions: [], daily: [], failureRate: null })),
    );

    fireEvent.click(await screen.findByRole("button", { name: "Show all time" }));

    await waitFor(() => expect(loadRollup).toHaveBeenLastCalledWith({}, expect.any(AbortSignal)));
    expect(screen.getByLabelText("All time")).toBeChecked();
  });

  it("lets a slow load be cancelled, says so without an error alert, and retries", async () => {
    const user = userEvent.setup();
    const signals: AbortSignal[] = [];
    const loadRollup = vi.fn((_query: unknown, signal: AbortSignal) => {
      signals.push(signal);
      return signals.length === 1 ? new Promise<never>(() => undefined) : Promise.resolve(makeAuditRollup());
    });
    render(<AuditRollupPanel loadRollup={loadRollup} onOpenSession={vi.fn()} now={NOW} />);

    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(signals[0].aborted).toBe(true);
    expect(screen.getByRole("heading", { name: "Loading cancelled" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("group", { name: "Sessions" })).toBeInTheDocument();
    expect(loadRollup).toHaveBeenCalledTimes(2);
  });

  describe("subagent runs (step 10.20)", () => {
    const renderSubagents = () => renderPanel(vi.fn().mockResolvedValue(makeSubagentRollup()));

    it("splits the totals into main agent and subagent runs", async () => {
      renderSubagents();
      expect(await screen.findByRole("group", { name: "Tool calls" })).toHaveTextContent("incl. 3 from subagent runs");
      expect(screen.getByRole("group", { name: "Calls by agent" })).toBeInTheDocument();
    });

    it("says how many sessions have unread runs, never as 0 subagent calls", async () => {
      renderSubagents();
      const tile = await screen.findByRole("group", { name: "Sessions with unread runs" });
      expect(tile).toHaveTextContent("1 of 2");
      expect(screen.getByText(/subagent calls are unknown, not 0/)).toBeInTheDocument();
    });

    it("shows no unread tile when every run was read", async () => {
      renderPanel(vi.fn().mockResolvedValue(makeSubagentRollup({ sessionsWithUnreadSubagentRuns: 0 })));
      await screen.findByRole("group", { name: "Sessions" });
      expect(screen.queryByRole("group", { name: "Sessions with unread runs" })).not.toBeInTheDocument();
    });

    it("adds a Subagent calls column: a count, the unread note, or n/a without the concept", async () => {
      renderSubagents();
      const table = await screen.findByRole("table", { name: "Sessions" });
      expect(within(table).getByRole("columnheader", { name: "Subagent calls" })).toBeInTheDocument();
      const rows = within(table).getAllByRole("row").slice(1);
      expect(rows[0]).toHaveTextContent("Fix the build");
      expect(rows[0]).toHaveTextContent("1 run unread");
      expect(rows[2]).toHaveTextContent("n/a");
    });

    it("leaves the column and split out when no session has a run", async () => {
      renderPanel();
      await screen.findByRole("table", { name: "Sessions" });
      expect(screen.queryByRole("columnheader", { name: "Subagent calls" })).not.toBeInTheDocument();
      expect(screen.queryByRole("group", { name: "Sessions with unread runs" })).not.toBeInTheDocument();
    });

    it("renders a hostile session title as text and has no axe violations", async () => {
      renderSubagents();
      await screen.findByRole("table", { name: "Sessions" });
      expect(screen.getByText(HOSTILE_LABEL)).toBeInTheDocument();
      expect(document.querySelector("img[src]")).toBeNull();
      expect(await axeViolations(document.body)).toEqual([]);
    });
  });
});
