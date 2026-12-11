// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SystemPromptInspector } from "./SystemPromptInspector.js";

const SAMPLE_TEXT =
  "Intro text.\n<securityRequirements>Follow OWASP.</securityRequirements>\n<skills><skill><name>graphify</name><description>Graph things.</description></skill></skills>";

const PARENT_TEXT =
  "<Frontend_guidance>\nLead text.\n<build_with_empathy>Design for people.</build_with_empathy>\nAfter text.\n</Frontend_guidance>\n" +
  "<toolSearchInstructions>Describe it.</toolSearchInstructions>";

function stubFetchText(text: string, ok = true, status = 200) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok, status, text: () => Promise.resolve(text) }),
  );
}

describe("SystemPromptInspector", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows a loading state, then the parsed menu and raw text once the fetch resolves", async () => {
    stubFetchText(SAMPLE_TEXT);

    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);

    expect(screen.getByText(/loading/i)).toBeInTheDocument();

    expect(await screen.findByRole("button", { name: /security requirements/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^graphify$/ })).toBeInTheDocument();
    // The raw-text panel renders adjacent tag-markup/content as sibling text
    // nodes with no per-run element boundary, so assert via the colored
    // section's own container rather than RTL's own-text getByText.
    expect(screen.getByTestId("prompt-node-root.1").textContent).toContain("Follow OWASP.");
  });

  it("shows a breadcrumb with the session title and model tag alongside the back button", async () => {
    stubFetchText(SAMPLE_TEXT);

    render(
      <SystemPromptInspector
        sessionId="session-1"
        sessionTitle="Phase 4 build"
        model="claude-sonnet-5"
        onClose={() => {}}
      />,
    );
    await screen.findByRole("button", { name: /security requirements/i });

    expect(screen.getByRole("button", { name: /back to session/i })).toBeInTheDocument();
    expect(screen.getByText("Phase 4 build")).toBeInTheDocument();
    expect(screen.getByText("claude-sonnet-5")).toBeInTheDocument();
  });

  it("defaults to the Readable format: the tag as a label in the heading, no tag in the body", async () => {
    stubFetchText(SAMPLE_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
    await screen.findByRole("button", { name: /security requirements/i });

    expect(screen.getByRole("radio", { name: "Readable" })).toBeChecked();
    const part = screen.getByTestId("prompt-node-root.1");
    expect(within(part).getByText("<securityRequirements>")).toBeInTheDocument();
    expect(part.querySelector(".prompt-body")!.textContent).toBe("Follow OWASP.");
  });

  it("switches to the Raw format, showing the opening and the closing tag around the exact text", async () => {
    stubFetchText(SAMPLE_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
    await screen.findByRole("button", { name: /security requirements/i });

    fireEvent.click(screen.getByRole("radio", { name: "Raw" }));

    expect(screen.getByRole("radio", { name: "Raw" })).toBeChecked();
    const raw = screen.getByTestId("prompt-node-root.1").querySelector("pre")!;
    expect(raw.textContent).toBe("<securityRequirements>Follow OWASP.</securityRequirements>");
    expect([...raw.querySelectorAll("b")].map((b) => b.textContent)).toEqual([
      "<securityRequirements>",
      "</securityRequirements>",
    ]);
  });

  it("labels the text that follows a part's subparts as continued, in Readable and Raw", async () => {
    stubFetchText(PARENT_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
    await screen.findByRole("button", { name: /^Frontend Guidance$/ });

    expect(screen.getByText("Frontend Guidance, continued after its subparts")).toBeInTheDocument();
    expect(screen.getByText("After text.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Raw" }));
    expect(screen.getByText("Frontend Guidance, continued after its subparts")).toBeInTheDocument();
    expect(screen.getByText("</Frontend_guidance>")).toBeInTheDocument();
  });

  it("hides a parent's subparts and continued text when collapsed, and keeps its heading and size", async () => {
    stubFetchText(PARENT_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
    await screen.findByRole("button", { name: /^Frontend Guidance$/ });
    expect(screen.getByText("Design for people.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Collapse Frontend Guidance" }));

    expect(screen.queryByText("Design for people.")).not.toBeInTheDocument();
    expect(screen.queryByText("After text.")).not.toBeInTheDocument();
    expect(screen.getByText("<Frontend_guidance>")).toBeInTheDocument();
    expect(screen.getByText(/tok total/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Expand Frontend Guidance" }));
    expect(screen.getByText("Design for people.")).toBeInTheDocument();
  });

  it("expands a collapsed parent when the nav selects one of its subparts", async () => {
    stubFetchText(PARENT_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Collapse Frontend Guidance" }));

    fireEvent.click(screen.getByRole("button", { name: /^Build With Empathy$/ }));

    expect(screen.getByText("Design for people.")).toBeInTheDocument();
  });

  it("filters the parts to one category from a chip, dims the other segments, and clears with All parts", async () => {
    stubFetchText(PARENT_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
    await screen.findByRole("button", { name: /^Frontend Guidance$/ });
    const chips = within(screen.getByRole("group", { name: "Filter by category" }));

    fireEvent.click(chips.getByRole("button", { name: /^Tools/ }));

    expect(chips.getByRole("button", { name: /^Tools/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Design for people.")).not.toBeInTheDocument();
    expect(screen.getByText("Describe it.")).toBeInTheDocument();
    const bar = within(screen.getByRole("group", { name: "Composition by category" }));
    expect(bar.getByRole("button", { name: /^How to work/ })).toHaveClass("is-dimmed");

    fireEvent.click(chips.getByRole("button", { name: "All parts" }));
    expect(screen.getByText("Design for people.")).toBeInTheDocument();
  });

  it("filters from a composition segment too", async () => {
    stubFetchText(PARENT_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
    await screen.findByRole("button", { name: /^Frontend Guidance$/ });

    fireEvent.click(within(screen.getByRole("group", { name: "Composition by category" })).getByRole("button", { name: /^Tools/ }));

    expect(screen.queryByText("Design for people.")).not.toBeInTheDocument();
  });

  it("clears the filter when the nav selects a part the filter hides", async () => {
    stubFetchText(PARENT_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
    await screen.findByRole("button", { name: /^Frontend Guidance$/ });
    fireEvent.click(within(screen.getByRole("group", { name: "Filter by category" })).getByRole("button", { name: /^Tools/ }));

    fireEvent.click(screen.getByRole("button", { name: /^Build With Empathy$/ }));

    expect(screen.getByText("Design for people.")).toBeInTheDocument();
  });

  it("shows the breadcrumb, tag and size of a level-three part in the description panel", async () => {
    stubFetchText(SAMPLE_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
    const name = await screen.findByRole("button", { name: /^Name$/ });

    fireEvent.click(name);

    const breadcrumb = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(breadcrumb).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Skills",
      "Skills",
      "graphify",
      "Name",
    ]);
    expect(screen.getByText(/^<name> · ≈ \d+ tok · \d+\.\d%$/)).toBeInTheDocument();
  });

  it("shows the composition bar with a chip per category in the prompt, estimates labeled", async () => {
    stubFetchText(SAMPLE_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
    await screen.findByRole("button", { name: /security requirements/i });

    const chips = within(screen.getByRole("group", { name: "Filter by category" }));
    expect(chips.getAllByRole("button").map((chip) => chip.textContent?.replace(/\d.*$/, "").trim())).toEqual([
      "All parts",
      "Identity and policy",
      "Skills",
    ]);
    expect(screen.getByText(/estimates from text length/i)).toBeInTheDocument();
  });

  it("shows a not-captured message when the session has no system-prompt artifact", async () => {
    stubFetchText("", false, 404);

    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);

    expect(await screen.findByText(/no system prompt/i)).toBeInTheDocument();
  });

  // §3.5 Accessibility: Escape closes the inspector; focus starts on Back.
  it("closes on Escape and starts with focus on the back button", async () => {
    stubFetchText(SAMPLE_TEXT);
    const onClose = vi.fn();
    render(<SystemPromptInspector sessionId="session-1" onClose={onClose} />);
    await screen.findByRole("button", { name: /security requirements/i });

    expect(screen.getByRole("button", { name: /back to session/i })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // §3.5 States (AsyncView).
  it("reports a failed load as an alert that changed nothing, and retries", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce({ ok: false, status: 404, text: () => Promise.resolve("") })
        .mockResolvedValue({ ok: true, status: 200, text: () => Promise.resolve(SAMPLE_TEXT) }),
    );
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the system prompt");
    expect(alert).toHaveTextContent(/nothing was changed/i);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("button", { name: /security requirements/i })).toBeInTheDocument();
  });

  it("shows a pi-agent-specific message mentioning npm run configure, with no VS Code hint and no link, on fetch failure", async () => {
    stubFetchText("", false, 404);

    render(<SystemPromptInspector sessionId="session-1" providerId="pi-agent" onClose={() => {}} />);

    expect(await screen.findByText(/npm run configure/i)).toBeInTheDocument();
    expect(screen.queryByText(/agentDebugLog/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("renders the captured prompt normally for a pi-agent session when the fetch succeeds", async () => {
    stubFetchText(SAMPLE_TEXT);

    render(<SystemPromptInspector sessionId="session-1" providerId="pi-agent" onClose={() => {}} />);

    expect(await screen.findByRole("button", { name: /security requirements/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^graphify$/ })).toBeInTheDocument();
  });

  it("shows a placeholder in the description panel until a section is selected", async () => {
    stubFetchText(SAMPLE_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
    await screen.findByRole("button", { name: /security requirements/i });

    expect(screen.getByText(/select a section/i)).toBeInTheDocument();
  });

  it("selecting a menu entry scrolls to and highlights the matching text-panel section, and shows its description", async () => {
    stubFetchText(SAMPLE_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
    const menuItem = await screen.findByRole("button", { name: /security requirements/i });

    fireEvent.click(menuItem);

    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(screen.getByText(/owasp top 10/i)).toBeInTheDocument();
  });

  // Step 13: the text pane is no longer tinted; the category color lives on
  // the menu swatches and the icicle.
  it("leaves every text-pane segment untinted and in the theme's text color", async () => {
    stubFetchText(SAMPLE_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
    await screen.findByRole("button", { name: /security requirements/i });

    const segments = document.querySelectorAll<HTMLElement>('[data-testid^="prompt-node-"]');
    expect(segments.length).toBeGreaterThan(0);
    for (const segment of segments) {
      expect(segment.style.color).toBe("");
      expect(segment.style.background).toBe("");
    }
  });

  it("paints each menu swatch with its category token and fallback", async () => {
    stubFetchText(SAMPLE_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);

    const security = await screen.findByRole("button", { name: /security requirements/i });
    const graphify = screen.getByRole("button", { name: /^graphify$/ });

    expect(security.querySelector<HTMLElement>("span")!.style.background).toBe("var(--color-prompt-identity, #6250d6)");
    expect(graphify.querySelector<HTMLElement>("span")!.style.background).toBe("var(--color-prompt-skills, #008cb3)");
  });

  // Step 10.11: at 600 px the fixed three columns pushed the page 83 px past
  // the panel; they stack by the inspector's own width now.
  it("stacks its columns in a narrow panel", async () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly callback: ResizeObserverCallback) {}
        observe(target: Element) {
          this.callback([{ target, contentRect: { width: 600 } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver);
        }
        unobserve() {}
        disconnect() {}
      },
    );
    stubFetchText(SAMPLE_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
    await screen.findByRole("button", { name: /security requirements/i });

    expect(screen.getByTestId("inspector-columns").style.gridTemplateColumns).toBe("minmax(0, 1fr)");
  });

  it("indents a depth-2 nav entry via a single padding shorthand, not a separate paddingLeft a later padding could clobber", async () => {
    stubFetchText(SAMPLE_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
    const depth2Item = await screen.findByRole("button", { name: /^graphify$/ });

    // depth 2 -> (2 - 1) * 14 + 8 = 22px, per the design spec's indent formula.
    // Asserted via the shorthand string (not .style.paddingLeft): a shorthand
    // containing var() never decomposes into readable longhands in any
    // engine, so a longhand-based assertion can't tell shorthand-last from
    // shorthand-first — checking the shorthand is the only way to pin the
    // fix (a single declaration, indent baked into its last value).
    expect(depth2Item.style.padding).toBe("4px var(--space-2) 4px 22px");
  });

  it("switches to the Icicle format, showing the composition chart wired to the same selection model", async () => {
    stubFetchText(SAMPLE_TEXT);
    render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
    await screen.findByRole("button", { name: /security requirements/i });

    fireEvent.click(screen.getByRole("radio", { name: "Icicle" }));

    expect(screen.getByRole("radio", { name: "Icicle" })).toBeChecked();
    const diagram = screen.getByRole("group", { name: /prompt composition icicle diagram/i });
    expect(diagram).toBeInTheDocument();

    fireEvent.click(within(diagram).getByText("Security Requirements"));

    expect(within(diagram).getByRole("button", { name: /^Security Requirements/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/owasp top 10/i)).toBeInTheDocument();
  });

  it("calls onClose when the close/back control is activated", async () => {
    stubFetchText(SAMPLE_TEXT);
    const onClose = vi.fn();
    render(<SystemPromptInspector sessionId="session-1" onClose={onClose} />);
    await screen.findByRole("button", { name: /security requirements/i });

    fireEvent.click(screen.getByRole("button", { name: /close|back/i }));

    expect(onClose).toHaveBeenCalled();
  });

  // vscode-extension.md G8/step 10.5: only where the product offers it and
  // the host can open a document.
  describe("Open prompt in editor", () => {
    it("has no such action without onOpenInEditor (standalone)", async () => {
      stubFetchText(SAMPLE_TEXT);
      render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} />);
      await screen.findByRole("button", { name: /security requirements/i });

      expect(screen.queryByRole("button", { name: "Open prompt in editor" })).not.toBeInTheDocument();
    });

    it("opens the raw system prompt text, unformatted, as a plain-text document", async () => {
      stubFetchText(SAMPLE_TEXT);
      const onOpenInEditor = vi.fn();
      render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} onOpenInEditor={onOpenInEditor} />);
      await screen.findByRole("button", { name: /security requirements/i });

      fireEvent.click(screen.getByRole("button", { name: "Open prompt in editor" }));

      expect(onOpenInEditor).toHaveBeenCalledWith(SAMPLE_TEXT);
    });

    it("offers it only once the prompt has loaded", async () => {
      stubFetchText("", false, 404);
      render(<SystemPromptInspector sessionId="session-1" onClose={() => {}} onOpenInEditor={vi.fn()} />);

      expect(screen.queryByRole("button", { name: "Open prompt in editor" })).not.toBeInTheDocument();
      await screen.findByText(/no system prompt captured/i);
      expect(screen.queryByRole("button", { name: "Open prompt in editor" })).not.toBeInTheDocument();
    });
  });
});
