// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TurnInspectorDetail } from "@agent-cost-analyzer/domain";
import { TurnInspector } from "./TurnInspector.js";
import { makeRun, makeTurnWithRuns } from "../test-support/subagent-fixture.js";

const TWO_ROUND_DETAIL: TurnInspectorDetail = {
  turnIndex: 3,
  userMessage: [{ kind: "text", text: "Fix the flaky test." }],
  rounds: [
    {
      request: {
        index: 0,
        addedMessages: [
          { kind: "text", text: "system: you are an agent" },
          { placeholder: true, kind: "file", sizeBytes: 7168 },
        ],
        toolCalls: [
          {
            name: "read_file",
            args: [{ kind: "text", text: "src/foo.ts" }],
            result: [{ placeholder: true, kind: "file", path: "src/foo.ts", sizeBytes: 14540 }],
          },
        ],
      },
      response: {
        index: 0,
        response: [{ kind: "text", text: "I read the file." }],
        reasoning: [{ kind: "text", text: "Let me check the file first." }],
      },
    },
    {
      request: { index: 1, addedMessages: [{ kind: "text", text: "tool result" }], toolCalls: [] },
      response: { index: 1, response: [{ kind: "text", text: "Done." }] },
    },
  ],
};

const ONE_ROUND_DETAIL: TurnInspectorDetail = {
  turnIndex: 0,
  userMessage: [{ kind: "text", text: "What does this do?" }],
  rounds: [
    {
      request: { index: 0, addedMessages: [], toolCalls: [] },
      response: { index: 0, response: [{ kind: "text", text: "It does the thing." }] },
    },
  ],
};

const ENCRYPTED_REASONING_DETAIL: TurnInspectorDetail = {
  turnIndex: 0,
  userMessage: [],
  rounds: [
    {
      request: { index: 0, addedMessages: [], toolCalls: [] },
      response: {
        index: 0,
        response: [{ kind: "text", text: "Working on it." }],
        reasoning: [{ kind: "text", text: "[encrypted]" }],
      },
    },
  ],
};

const JSON_PAYLOAD_DETAIL: TurnInspectorDetail = {
  turnIndex: 0,
  userMessage: [],
  rounds: [
    {
      request: { index: 0, addedMessages: [], toolCalls: [] },
      response: {
        index: 0,
        response: [
          {
            kind: "text",
            text: '{"type":"tool_call","name":"read_file","arguments":"{\\"filePath\\":\\"src/foo.ts\\"}"}',
          },
        ],
      },
    },
  ],
};

function stubFetchJson(body: unknown, ok = true, status = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok, status, json: () => Promise.resolve(body) }),
  );
}

const known = (value: number) => ({ known: true as const, value });
const roundUsage = (overrides: Record<string, unknown> = {}) => ({
  model: "gpt-x",
  uncachedInput: known(1200),
  cacheWrite: known(0),
  cacheRead: known(48_000),
  tool: known(0),
  vision: known(0),
  reasoning: known(310),
  output: known(950),
  costAiCredits: known(0.4213),
  ...overrides,
});

function withUsage(detail: TurnInspectorDetail, usages: (Record<string, unknown> | undefined)[]): TurnInspectorDetail {
  return {
    ...detail,
    rounds: detail.rounds.map((round, index) => {
      const usage = usages[index];
      return usage ? { ...round, usage } : round;
    }),
  } as TurnInspectorDetail;
}

describe("TurnInspector", () => {
  describe("per-round usage", () => {
    it("shows the selected round's figures in a labeled group and follows the round switch", async () => {
      stubFetchJson(
        withUsage(TWO_ROUND_DETAIL, [
          roundUsage(),
          roundUsage({ output: known(77), costAiCredits: { known: false, reason: "The log keeps AI Credits per turn only." } }),
        ]),
      );
      render(<TurnInspector sessionId="s" turnIndex={3} usageDataAvailable={true} onClose={() => {}} />);
      await screen.findByText("Request · round 0");

      const first = screen.getByRole("group", { name: "Round 0 usage" });
      expect(within(first).getByText("Uncached input 1.2k")).toBeInTheDocument();
      expect(within(first).getByText("Cache read 48k")).toBeInTheDocument();
      expect(within(first).getByText("AI Credits 0.42")).toBeInTheDocument();
      expect(first).toHaveAttribute("aria-live", "polite");

      fireEvent.click(screen.getByRole("radio", { name: "Round 1" }));
      const second = screen.getByRole("group", { name: "Round 1 usage" });
      expect(within(second).getByText("Output 77")).toBeInTheDocument();
      expect(
        within(second).getByText("AI Credits unknown (The log keeps AI Credits per turn only.)"),
      ).toBeInTheDocument();
      expect(within(second).queryByText(/AI Credits 0/)).not.toBeInTheDocument();
    });

    it("says per-round usage is unknown when the round has none", async () => {
      stubFetchJson(withUsage(TWO_ROUND_DETAIL, [undefined, undefined]));
      render(<TurnInspector sessionId="s" turnIndex={3} usageDataAvailable={true} onClose={() => {}} />);
      await screen.findByText("Request · round 0");
      const group = screen.getByRole("group", { name: "Round 0 usage" });
      expect(within(group).getByText("per-round usage unknown")).toBeInTheDocument();
    });

    it("shows the figures for a turn with one round, without a round switch", async () => {
      stubFetchJson(withUsage(ONE_ROUND_DETAIL, [roundUsage()]));
      render(<TurnInspector sessionId="s" turnIndex={0} usageDataAvailable={true} onClose={() => {}} />);
      await screen.findByText("Request · round 0");
      expect(screen.queryByRole("radio", { name: "Round 0" })).not.toBeInTheDocument();
      expect(within(screen.getByRole("group", { name: "Round 0 usage" })).getByText("Output 950")).toBeInTheDocument();
    });
  });


  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows a loading state, then round 0's card pair once the fetch resolves", async () => {
    stubFetchJson(TWO_ROUND_DETAIL);

    render(
      <TurnInspector
        sessionId="session-1"
        turnIndex={3}
        usageDataAvailable={true}
        onClose={() => {}}
      />,
    );

    expect(screen.getByText(/loading/i)).toBeInTheDocument();

    expect(await screen.findByText("Request · round 0")).toBeInTheDocument();
    expect(screen.getByText("Response · round 0")).toBeInTheDocument();
    expect(screen.queryByText("Request · round 1")).not.toBeInTheDocument();
    expect(screen.queryByText("Response · round 1")).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/sessions/session-1/turns/3", { signal: expect.any(AbortSignal) });
  });

  it("switches rounds via the round selector without refetching", async () => {
    stubFetchJson(TWO_ROUND_DETAIL);

    render(
      <TurnInspector sessionId="session-1" turnIndex={3} usageDataAvailable={true} onClose={() => {}} />,
    );
    await screen.findByText("Request · round 0");

    expect(screen.getByText("2 rounds in this turn")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Round 1" }));

    expect(screen.getByText("Request · round 1")).toBeInTheDocument();
    expect(screen.getByText("Response · round 1")).toBeInTheDocument();
    expect(screen.queryByText("Request · round 0")).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("hides the round selector when the turn made only one round-trip", async () => {
    stubFetchJson(ONE_ROUND_DETAIL);

    render(
      <TurnInspector sessionId="session-1" turnIndex={0} usageDataAvailable={true} onClose={() => {}} />,
    );
    await screen.findByText("Request · round 0");

    expect(screen.queryByText(/round in this turn/)).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Round 0" })).not.toBeInTheDocument();
  });

  it("shows a header with the 1-indexed turn number, trigger tag, session title, and back button", async () => {
    stubFetchJson(TWO_ROUND_DETAIL);

    render(
      <TurnInspector
        sessionId="session-1"
        turnIndex={3}
        sessionTitle="Phase 9.5 build"
        triggeredEvent="compaction"
        usageDataAvailable={true}
        onClose={() => {}}
      />,
    );
    await screen.findByText("Request · round 0");

    expect(screen.getByText("Turn 4 inspector")).toBeInTheDocument();
    expect(screen.getByText("Phase 9.5 build")).toBeInTheDocument();
    expect(screen.getByText("compaction")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /back to session/i })).toBeInTheDocument();
  });

  it("shows a Pretty/Raw format control in the header", async () => {
    stubFetchJson(TWO_ROUND_DETAIL);

    render(
      <TurnInspector sessionId="session-1" turnIndex={3} usageDataAvailable={true} onClose={() => {}} />,
    );
    await screen.findByText("Request · round 0");

    expect(screen.getByRole("radio", { name: "Pretty" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Raw" })).toBeInTheDocument();
  });

  it("shows the turn's originating user message above the rounds", async () => {
    stubFetchJson(TWO_ROUND_DETAIL);

    render(
      <TurnInspector sessionId="session-1" turnIndex={3} usageDataAvailable={true} onClose={() => {}} />,
    );
    await screen.findByText("Request · round 0");

    expect(screen.getByText("User message")).toBeInTheDocument();
    expect(screen.getByText("Fix the flaky test.")).toBeInTheDocument();
  });

  it("labels a tool call's args and result sub-sections", async () => {
    stubFetchJson(TWO_ROUND_DETAIL);

    render(
      <TurnInspector sessionId="session-1" turnIndex={3} usageDataAvailable={true} onClose={() => {}} />,
    );
    await screen.findByText("Request · round 0");

    expect(screen.getByText("Args")).toBeInTheDocument();
    expect(screen.getByText("Result")).toBeInTheDocument();
  });

  it("renders attachment chips without emoji, falling back to size-only when there's no path", async () => {
    stubFetchJson(TWO_ROUND_DETAIL);

    const { container } = render(
      <TurnInspector sessionId="session-1" turnIndex={3} usageDataAvailable={true} onClose={() => {}} />,
    );
    await screen.findByText("Request · round 0");

    expect(container.textContent).not.toMatch(/🖼️|📄/);
    expect(screen.getAllByText(/src\/foo\.ts/).length).toBeGreaterThan(0);
    expect(screen.getByText(/14\.2 KB/)).toBeInTheDocument();
    expect(screen.getByText("7.0 KB")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/undefined/);
  });

  it("shows reasoning inline under the response when present, with no toggle needed", async () => {
    stubFetchJson(TWO_ROUND_DETAIL);

    render(
      <TurnInspector sessionId="session-1" turnIndex={3} usageDataAvailable={true} onClose={() => {}} />,
    );
    await screen.findByText("Request · round 0");

    expect(screen.getByText("Let me check the file first.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reasoning/i })).not.toBeInTheDocument();
  });

  // pi's context_edit: the response and tool result stay visible, marked.
  it("marks a response and a tool call a later context edit left out of the model's context", async () => {
    stubFetchJson({
      turnIndex: 0,
      userMessage: [],
      rounds: [
        {
          request: {
            index: 0,
            addedMessages: [],
            toolCalls: [
              {
                name: "read",
                args: [],
                result: [{ kind: "text", text: "contents" }],
                contextEdit: { kind: "replaced", note: "Tool result replaced later." },
              },
            ],
          },
          response: {
            index: 0,
            response: [{ kind: "text", text: "1. truncated" }],
            contextEdit: { kind: "omitted", note: "Left out of later requests; tokens still count." },
          },
        },
      ],
    } satisfies TurnInspectorDetail);

    render(<TurnInspector sessionId="session-1" turnIndex={0} usageDataAvailable={true} onClose={() => {}} />);
    await screen.findByText("Request · round 0");

    expect(screen.getByText("1. truncated")).toBeInTheDocument();
    expect(screen.getByText("omitted from later context")).toBeInTheDocument();
    expect(screen.getByText("Left out of later requests; tokens still count.")).toBeInTheDocument();
    expect(screen.getByText("replaced in later context")).toBeInTheDocument();
    expect(screen.getByText("Tool result replaced later.")).toBeInTheDocument();
  });

  it("renders encrypted reasoning as a labeled state, not the literal string", async () => {
    stubFetchJson(ENCRYPTED_REASONING_DETAIL);

    const { container } = render(
      <TurnInspector sessionId="session-1" turnIndex={0} usageDataAvailable={true} onClose={() => {}} />,
    );
    await screen.findByText("Request · round 0");

    expect(screen.getByText("encrypted")).toBeInTheDocument();
    expect(screen.getByText(/withheld by the provider/i)).toBeInTheDocument();
    expect(container.querySelector("pre")?.textContent).not.toContain("[encrypted]");
  });

  it("pretty-prints JSON payloads by default, and shows the raw bytes when Raw is selected", async () => {
    stubFetchJson(JSON_PAYLOAD_DETAIL);

    const { container } = render(
      <TurnInspector sessionId="session-1" turnIndex={0} usageDataAvailable={true} onClose={() => {}} />,
    );
    await screen.findByText("Request · round 0");

    expect(container.textContent).toContain('"filePath": "src/foo.ts"');

    fireEvent.click(screen.getByRole("radio", { name: "Raw" }));

    expect(container.textContent).toContain(
      '{"type":"tool_call","name":"read_file","arguments":"{\\"filePath\\":\\"src/foo.ts\\"}"}',
    );
  });

  it("shows the actionable logging-disabled message, without fetching, when the session has no usage data at all", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    render(
      <TurnInspector sessionId="session-1" turnIndex={0} usageDataAvailable={false} onClose={() => {}} />,
    );

    expect(screen.getByText(/enable agentDebugLog\.fileLogging\.enabled/i)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("shows the no-round-trip message when usage data exists but this turn made no request", async () => {
    stubFetchJson({ turnIndex: 0, userMessage: [], rounds: [] });

    render(
      <TurnInspector sessionId="session-1" turnIndex={0} usageDataAvailable={true} onClose={() => {}} />,
    );

    expect(await screen.findByText(/made no request to the model/i)).toBeInTheDocument();
  });

  it("shows the detail's unavailable reason, not 'no model request', for an unknown turn", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            turnIndex: 0,
            userMessage: [],
            rounds: [],
            unavailableReason: "No Copilot CLI event log was found for this session.",
          } satisfies TurnInspectorDetail),
      }),
    );

    render(<TurnInspector sessionId="session-1" turnIndex={0} usageDataAvailable={true} onClose={() => {}} />);

    expect(await screen.findByRole("heading", { name: "Not available" })).toBeInTheDocument();
    expect(screen.getByText("No Copilot CLI event log was found for this session.")).toBeInTheDocument();
    expect(screen.queryByText(/made no request to the model/i)).not.toBeInTheDocument();
  });

  // §3.5 States (AsyncView).
  describe("states", () => {
    it("explains an uncaptured session as an empty state, not an error", () => {
      vi.stubGlobal("fetch", vi.fn());

      render(<TurnInspector sessionId="session-1" turnIndex={0} usageDataAvailable={false} onClose={() => {}} />);

      expect(screen.getByRole("heading", { name: "No request or response captured" })).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("says a load failed, that nothing changed, and retries", async () => {
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockResolvedValueOnce({ ok: false, status: 500, json: () => Promise.resolve({ error: "boom" }) })
          .mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve(TWO_ROUND_DETAIL) }),
      );
      render(<TurnInspector sessionId="session-1" turnIndex={3} usageDataAvailable={true} onClose={() => {}} />);

      const alert = await screen.findByRole("alert");
      expect(alert).toHaveTextContent("Failed to load this turn's request/response data.");
      expect(alert).toHaveTextContent(/nothing was changed/i);
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));

      expect(await screen.findByText("Request · round 0")).toBeInTheDocument();
    });

    it("shows a turn without a model request as an empty state", async () => {
      stubFetchJson({ turnIndex: 0, userMessage: [], rounds: [] });

      render(<TurnInspector sessionId="session-1" turnIndex={0} usageDataAvailable={true} onClose={() => {}} />);

      expect(await screen.findByRole("heading", { name: "No model request" })).toBeInTheDocument();
    });
  });

  // §3.5 Accessibility: Escape closes the inspector; focus starts on Back.
  it("closes on Escape and starts with focus on the back button", async () => {
    stubFetchJson(TWO_ROUND_DETAIL);
    const onClose = vi.fn();
    render(<TurnInspector sessionId="session-1" turnIndex={3} usageDataAvailable={true} onClose={onClose} />);
    await screen.findByText("Request · round 0");

    expect(screen.getByRole("button", { name: /back to session/i })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("calls onClose when the back button is activated", async () => {
    stubFetchJson(TWO_ROUND_DETAIL);
    const onClose = vi.fn();

    render(
      <TurnInspector sessionId="session-1" turnIndex={3} usageDataAvailable={true} onClose={onClose} />,
    );
    await screen.findByText("Request · round 0");

    fireEvent.click(screen.getByRole("button", { name: /back to session/i }));

    expect(onClose).toHaveBeenCalled();
  });

  it("lets a slow load be cancelled, says so without an error alert, and retries", async () => {
    const user = userEvent.setup();
    const fetchStub = vi
      .fn()
      .mockImplementationOnce(
        (_url: string, init: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
          }),
      )
      .mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve(TWO_ROUND_DETAIL) });
    vi.stubGlobal("fetch", fetchStub);
    render(<TurnInspector sessionId="session-1" turnIndex={3} usageDataAvailable={true} onClose={() => {}} />);

    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(fetchStub.mock.calls[0][1].signal.aborted).toBe(true);
    expect(screen.getByRole("heading", { name: "Loading cancelled" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Request · round 0")).toBeInTheDocument();
    expect(fetchStub).toHaveBeenCalledTimes(2);
  });
});

describe("TurnInspector subagent note (D4: text only, no button)", () => {
  const props = { sessionId: "session-1", turnIndex: 2, usageDataAvailable: false, onClose: () => {} };

  it("has no note without runs", () => {
    render(<TurnInspector {...props} />);
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("says how many runs are left out and where their credits are, with no button added", () => {
    const turn = makeTurnWithRuns([makeRun(), makeRun({ id: "call_2", costAiCredits: { known: true, value: 11.95 } })]);
    render(<TurnInspector {...props} turn={turn} />);

    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("2 subagent runs are not shown here.");
    expect(note).toHaveTextContent("Their 42.06 AI Credits are in this turn's total. The rounds below are the main agent's.");
    expect(within(note).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /see subagents/i })).not.toBeInTheDocument();
  });

  it("does not say 'matched by time' in the note", () => {
    render(<TurnInspector {...props} turn={makeTurnWithRuns([makeRun({ attribution: "timestamp" })])} />);
    expect(screen.getByRole("note")).not.toHaveTextContent(/matched by time/);
  });

  it("renders hostile text only as text", () => {
    const turn = makeTurnWithRuns([makeRun({ agentName: "<img src=x onerror=alert(1)>" })]);
    const { container } = render(<TurnInspector {...props} turn={turn} />);
    expect(container.querySelector("img")).toBeNull();
  });
});
