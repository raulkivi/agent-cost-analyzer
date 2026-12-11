// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildPartBlocks } from "../lib/prompt-parts.js";
import type { PartBlock } from "../lib/prompt-parts.js";
import { parseSystemPrompt } from "../lib/system-prompt-parser.js";
import { computePartSizes } from "../lib/system-prompt-part-sizes.js";
import { PromptPart } from "./PromptPart.js";

const TEXT =
  "<Frontend_guidance>\nFirst paragraph.\n\nSecond paragraph.\n<build_with_empathy>Design for people.</build_with_empathy>\nAfter text.\n</Frontend_guidance>\nLoose end.";

function blocks(): PartBlock[] {
  const { root, malformed } = parseSystemPrompt(TEXT);
  return buildPartBlocks(root, malformed, TEXT, computePartSizes(root));
}

function renderBlock(index: number, props: Partial<React.ComponentProps<typeof PromptPart>> = {}) {
  return render(
    <PromptPart block={blocks()[index]} format="readable" selectedId={null} collapsed={false} onToggleCollapse={() => {}} {...props} />,
  );
}

describe("PromptPart", () => {
  it("shows the friendly name, the literal tag and the size in the heading", () => {
    renderBlock(0);

    expect(screen.getByText("Frontend Guidance")).toBeInTheDocument();
    expect(screen.getByText("<Frontend_guidance>")).toBeInTheDocument();
    expect(screen.getByText(/≈ \d+ tok total · \d+ own · \d+\.\d%/)).toBeInTheDocument();
  });

  it("labels untagged text 'untagged'", () => {
    renderBlock(3);

    expect(screen.getByText("untagged")).toBeInTheDocument();
  });

  it("sets Readable text as paragraphs with no tag in the body", () => {
    const { container } = renderBlock(0);

    const paragraphs = [...container.querySelectorAll(".prompt-body p")].map((p) => p.textContent);
    expect(paragraphs).toEqual(["First paragraph.", "Second paragraph."]);
    expect(container.querySelector(".prompt-body")!.textContent).not.toContain("<");
  });

  it("shows Raw text exactly, with the opening and closing tags in bold", () => {
    const { container } = renderBlock(2, { format: "raw" });

    const pre = container.querySelector("pre.prompt-raw")!;
    expect(pre.textContent).toBe("\nAfter text.\n</Frontend_guidance>");
    expect([...pre.querySelectorAll("b")].map((b) => b.textContent)).toEqual(["</Frontend_guidance>"]);
  });

  it("shows both tags in Raw for a part with no subparts", () => {
    const { container } = renderBlock(1, { format: "raw" });

    expect([...container.querySelectorAll("pre b")].map((b) => b.textContent)).toEqual([
      "<build_with_empathy>",
      "</build_with_empathy>",
    ]);
  });

  it("labels the text after the subparts 'continued after its subparts'", () => {
    renderBlock(2);

    expect(screen.getByText("Frontend Guidance, continued after its subparts")).toBeInTheDocument();
    expect(screen.getByText("After text.")).toBeInTheDocument();
  });

  it("gives a nested part one more rail per level", () => {
    const { container } = renderBlock(1);

    expect(container.querySelectorAll(".prompt-rail")).toHaveLength(2);
    expect(container.querySelectorAll(".prompt-rail--nested")).toHaveLength(1);
  });

  it("paints the rail with the category token and fallback, and nothing behind the text", () => {
    const { container } = renderBlock(0);

    expect(container.querySelector<HTMLElement>(".prompt-rail")!.style.background).toBe("var(--color-prompt-work, #2a78d6)");
    expect(container.querySelector<HTMLElement>(".prompt-main")!.style.background).toBe("");
  });

  it("offers Collapse on a parent only, as a toggle that reports its state", () => {
    const onToggleCollapse = vi.fn();
    renderBlock(0, { onToggleCollapse });

    const button = screen.getByRole("button", { name: "Collapse Frontend Guidance" });
    expect(button).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(button);

    expect(onToggleCollapse).toHaveBeenCalledWith(blocks()[0].nodeId);
  });

  it("reads Expand when collapsed", () => {
    renderBlock(0, { collapsed: true });

    expect(screen.getByRole("button", { name: "Expand Frontend Guidance" })).toHaveAttribute("aria-expanded", "false");
  });

  it("has no Collapse button on a leaf or a continued block", () => {
    renderBlock(1);
    renderBlock(2);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("marks the selected heading and every block inside the selected part", () => {
    const list = blocks();
    const { container } = renderBlock(1, { selectedId: list[0].nodeId });

    expect(container.querySelector(".prompt-part--in-selection")).not.toBeNull();
    expect(container.querySelector("[aria-current]")).toBeNull();

    const selfSelected = renderBlock(0, { selectedId: list[0].nodeId });
    expect(selfSelected.container.querySelector(".prompt-head")).toHaveAttribute("aria-current", "true");
  });

  it("is addressable by its node id for the nav's scroll-to", () => {
    const { container } = renderBlock(0);

    expect(container.ownerDocument.getElementById(`prompt-node-${blocks()[0].nodeId}`)).not.toBeNull();
  });

  it("reads an unknown size as such", () => {
    const { root, malformed } = parseSystemPrompt(TEXT);
    const unknown = buildPartBlocks(root, malformed, TEXT, null)[0];
    render(<PromptPart block={unknown} format="readable" selectedId={null} collapsed={false} onToggleCollapse={() => {}} />);

    expect(screen.getByText("size unknown")).toBeInTheDocument();
    expect(screen.queryByText(/0%/)).not.toBeInTheDocument();
  });
});
