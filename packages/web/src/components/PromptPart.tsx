// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { promptColor } from "../lib/prompt-categories.js";
import type { PartBlock, PartFormat } from "../lib/prompt-parts.js";

interface PromptPartProps {
  block: PartBlock;
  format: PartFormat;
  selectedId: string | null;
  collapsed: boolean;
  onToggleCollapse: (nodeId: string) => void;
}

export function promptNodeDomId(block: Pick<PartBlock, "kind" | "nodeId">): string {
  return block.kind === "part" ? `prompt-node-${block.nodeId}` : `prompt-node-${block.nodeId}-continued`;
}

// Readable sets each blank-line-separated instruction as a paragraph.
function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== "");
}

// One block of the system prompt: a category rail in the margin, a heading
// with the literal tag and size, and the text. Color marks the category in
// the margin only; nothing is tinted behind the text.
export function PromptPart({ block, format, selectedId, collapsed, onToggleCollapse }: PromptPartProps) {
  const isPart = block.kind === "part";
  const inSelection = selectedId !== null && block.path.includes(selectedId);
  const classes = ["prompt-part", block.depth === 1 && isPart ? "prompt-part--top" : "", inSelection ? "prompt-part--in-selection" : ""];
  const rail = { background: promptColor(block.categoryId) };
  const domId = promptNodeDomId(block);

  return (
    <section
      id={domId}
      data-testid={domId}
      className={classes.filter(Boolean).join(" ")}
      aria-label={isPart ? block.name : `${block.name}, continued`}
    >
      <div className="prompt-rail" style={rail} aria-hidden="true" />
      {Array.from({ length: block.depth - 1 }, (_, level) => (
        <div key={level} className="prompt-rail prompt-rail--nested" style={rail} aria-hidden="true" />
      ))}
      <div className="prompt-main">
        {isPart ? (
          <div className="prompt-head" aria-current={block.nodeId === selectedId ? "true" : undefined}>
            <span className="prompt-name">{block.name}</span>
            <span className="prompt-tag">{block.tag ?? "untagged"}</span>
            <span className="prompt-size">{block.size}</span>
            {block.hasChildren && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                aria-expanded={!collapsed}
                aria-label={`${collapsed ? "Expand" : "Collapse"} ${block.name}`}
                onClick={() => onToggleCollapse(block.nodeId)}
              >
                {collapsed ? "Expand" : "Collapse"}
              </button>
            )}
          </div>
        ) : (
          <span className="prompt-cont">{block.name}, continued after its subparts</span>
        )}
        {format === "readable" ? (
          <div className="prompt-body">
            {paragraphs(block.text).map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>
        ) : (
          <pre className="prompt-raw">
            {block.openTag && <b>{block.openTag}</b>}
            {block.text}
            {block.closeTag && <b>{block.closeTag}</b>}
          </pre>
        )}
      </div>
    </section>
  );
}
