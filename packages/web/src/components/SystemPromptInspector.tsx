// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useEffect, useMemo, useRef, useState } from "react";
import { fetchSystemPromptText } from "../api-client/sessions.js";
import { PromptCompositionIcicle } from "../charts/PromptCompositionIcicle.js";
import { useEscapeKey, useFocusReturn } from "../lib/focus.js";
import { inspectorLayout } from "../lib/inspector-layout.js";
import { describeTag } from "../lib/system-prompt-descriptions.js";
import { buildComposition } from "../lib/prompt-composition.js";
import { buildPartBlocks, partBreadcrumb, visibleBlocks } from "../lib/prompt-parts.js";
import type { PartFormat } from "../lib/prompt-parts.js";
import type { PromptCategoryId } from "../lib/prompt-categories.js";
import { assignCategories, assignColors, buildMenu } from "../lib/system-prompt-menu.js";
import type { MenuEntry } from "../lib/system-prompt-menu.js";
import { computePartSizes } from "../lib/system-prompt-part-sizes.js";
import type { PartSizes } from "../lib/system-prompt-part-sizes.js";
import { parseSystemPrompt } from "../lib/system-prompt-parser.js";
import { scrollBehavior } from "../lib/reduced-motion.js";
import type { PromptNode } from "../lib/system-prompt-parser.js";
import { useContainerWidth } from "../lib/use-container-width.js";
import { CompositionBar } from "./CompositionBar.js";
import { promptNodeDomId, PromptPart } from "./PromptPart.js";
import { AsyncView } from "./ui/AsyncView.js";
import { Blueprint } from "./ui/Blueprint.js";
import { SegmentedControl } from "./ui/SegmentedControl.js";
import { Tag } from "./ui/Tag.js";

interface SystemPromptInspectorProps {
  sessionId: string;
  sessionTitle?: string;
  model?: string;
  providerId?: string;
  onClose: () => void;
  // Opens the raw prompt text in the host's editor (vscode-extension.md G8).
  // Passed only when the product offers it and the host can open a
  // document; without it there's no such action.
  onOpenInEditor?: (text: string) => void;
  // The text lookup; the feature passes its API client's, so the inspector
  // runs without the module-level transport.
  loadPromptText?: (sessionId: string) => Promise<string>;
}

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; text: string };

type PromptFormat = PartFormat | "icicle";

const FORMAT_OPTIONS = [
  { value: "readable", label: "Readable" },
  { value: "raw", label: "Raw" },
  { value: "icicle", label: "Icicle" },
] as const;

// Structure nav indent: ~14px per depth (roughly 1 character advance in the
// 12px UI font) plus an 8px base offset. Built as a single `padding`
// shorthand (not a separate `paddingLeft`) because a later `padding`
// declaration in the same style object would silently reset paddingLeft to
// its shorthand default, flattening the tree visually — a real bug this
// structure avoids by construction.
function navButtonPadding(depth: number): string {
  const indent = (depth - 1) * 14 + 8;
  return `4px var(--space-2) 4px ${indent}px`;
}

// The sizes are estimates from character offsets; a prompt the module
// rejects (over its limits) has unknown sizes, not zero.
function sizesOf(root: PromptNode): PartSizes | null {
  try {
    return computePartSizes(root);
  } catch {
    return null;
  }
}

export function SystemPromptInspector({
  sessionId,
  sessionTitle,
  model,
  providerId,
  onClose,
  onOpenInEditor,
  loadPromptText = fetchSystemPromptText,
}: SystemPromptInspectorProps) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  // Its columns follow its own width (step 10.11).
  const [containerRef, containerWidth] = useContainerWidth<HTMLDivElement>();
  const columns = inspectorLayout(containerWidth);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [format, setFormat] = useState<PromptFormat>("readable");
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [category, setCategory] = useState<PromptCategoryId | null>(null);
  // A new object per request, so selecting the same node again scrolls again.
  const [scrollRequest, setScrollRequest] = useState<{ id: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  // §3.5: focus starts on Back and returns to the opener; Escape closes.
  const backButton = useRef<HTMLButtonElement>(null);
  useFocusReturn(backButton);
  useEscapeKey(onClose);

  useEffect(() => {
    let canceled = false;
    setState({ status: "loading" });
    setSelectedId(null);
    setCollapsed(new Set());
    setCategory(null);
    loadPromptText(sessionId)
      .then((text) => {
        if (!canceled) setState({ status: "ready", text });
      })
      .catch(() => {
        if (!canceled) {
          setState({
            status: "error",
            message:
              providerId === "pi-agent"
                ? "No system prompt captured for this session — run `npm run configure` to optionally install pi's system-prompt capture extension, then start a new pi session and try again."
                : "No system prompt captured for this session — enable agentDebugLog.fileLogging.enabled and reload VS Code.",
          });
        }
      });
    return () => {
      canceled = true;
    };
  }, [loadPromptText, sessionId, providerId, attempt]);

  const parsed = useMemo(
    () => (state.status === "ready" ? parseSystemPrompt(state.text) : null),
    [state],
  );
  const menu = useMemo(
    () => (parsed && state.status === "ready" ? buildMenu(parsed.root, parsed.malformed, state.text) : []),
    [parsed, state],
  );
  const blocks = useMemo(
    () =>
      parsed && state.status === "ready"
        ? buildPartBlocks(parsed.root, parsed.malformed, state.text, sizesOf(parsed.root))
        : [],
    [parsed, state],
  );
  const composition = useMemo(
    () => (parsed ? buildComposition(parsed.root, parsed.malformed, sizesOf(parsed.root)) : []),
    [parsed],
  );
  const categories = useMemo(() => (parsed ? assignCategories(parsed.root, parsed.malformed) : new Map()), [parsed]);
  const shown = useMemo(
    () => (format === "icicle" ? [] : visibleBlocks(blocks, { format, collapsed, category })),
    [blocks, format, collapsed, category],
  );

  const icicleColors = useMemo(() => (parsed ? assignColors(parsed.root, parsed.malformed) : new Map()), [parsed]);

  const selectedEntry: MenuEntry | undefined = menu.find((entry) => entry.node.id === selectedId);

  useEffect(() => {
    if (!scrollRequest) return;
    const block = blocks.find((candidate) => candidate.kind === "part" && candidate.nodeId === scrollRequest.id);
    if (!block) return;
    document.getElementById(promptNodeDomId(block))?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
  }, [scrollRequest, blocks]);

  // A selection the filter or a collapsed ancestor would hide is made
  // visible first, so the nav always lands on the part.
  function selectNode(node: PromptNode): void {
    setSelectedId(node.id);
    const block = blocks.find((candidate) => candidate.kind === "part" && candidate.nodeId === node.id);
    if (block) {
      const ancestors = block.path.slice(0, -1);
      if (ancestors.some((id) => collapsed.has(id))) {
        setCollapsed(new Set([...collapsed].filter((id) => !ancestors.includes(id))));
      }
      if (category !== null && categories.get(node.id) !== category) setCategory(null);
    }
    setScrollRequest({ id: node.id });
  }

  function toggleCollapse(nodeId: string): void {
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(nodeId)) next.add(nodeId);
      return next;
    });
  }

  const selectedBlock = blocks.find((block) => block.kind === "part" && block.nodeId === selectedId);
  const breadcrumb = selectedId ? partBreadcrumb(blocks, selectedId) : null;

  return (
    <div
      ref={containerRef}
      style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)", padding: "var(--space-4)" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", flexWrap: "wrap" }}>
        <button ref={backButton} type="button" className="btn btn-secondary" onClick={onClose}>
          ← Back to session
        </button>
        {sessionTitle && (
          <span className="text-muted" style={{ fontSize: 12 }}>
            {sessionTitle}
          </span>
        )}
        <h4 style={{ margin: 0 }}>System prompt inspector</h4>
        {model && <Tag variant="accent">{model}</Tag>}
        {onOpenInEditor && state.status === "ready" && (
          <button
            type="button"
            className="btn btn-secondary"
            style={{ marginLeft: "auto" }}
            onClick={() => onOpenInEditor(state.text)}
          >
            Open prompt in editor
          </button>
        )}
      </div>

      <AsyncView
        status={state.status}
        loadingText="Loading system prompt…"
        readyText="System prompt loaded."
        error={
          state.status === "error"
            ? {
                title: "Couldn't load the system prompt",
                details: state.message,
                onRetry: () => setAttempt((current) => current + 1),
              }
            : undefined
        }
      >
        {state.status === "ready" && parsed && (
          <>
          <CompositionBar entries={composition} selected={category} onSelect={setCategory} />
          <div
            data-testid="inspector-columns"
            style={{
              display: "grid",
              gridTemplateColumns: columns.columns,
              gap: "var(--space-4)",
              alignItems: "start",
            }}
          >
            <Blueprint
              style={{ padding: "var(--space-3)", maxHeight: "70vh", overflow: "auto" }}
            >
              <div className="card-kicker" style={{ marginBottom: "var(--space-2)" }}>
                Structure
              </div>
              <nav style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                {menu.map((entry) => (
                  <button
                    key={entry.node.id}
                    type="button"
                    onClick={() => selectNode(entry.node)}
                    title={entry.fullPath}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      background: entry.node.id === selectedId ? "var(--color-surface)" : "transparent",
                      border: "none",
                      borderRadius: 0,
                      cursor: "pointer",
                      font: "inherit",
                      fontSize: 12,
                      textAlign: "left",
                      color: "var(--color-text)",
                      padding: navButtonPadding(entry.node.depth),
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{ width: 8, height: 8, flexShrink: 0, background: entry.color }}
                    />
                    <span className="truncate">{entry.label}</span>
                  </button>
                ))}
              </nav>
            </Blueprint>

            <Blueprint style={{ padding: "var(--space-3)", maxHeight: "70vh", overflow: "auto" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "var(--space-2)",
                  marginBottom: "var(--space-2)",
                }}
              >
                <div className="card-kicker">{format === "icicle" ? "Composition" : "System prompt text"}</div>
                <SegmentedControl name="promptFormat" options={FORMAT_OPTIONS} value={format} onChange={setFormat} />
              </div>
              {format === "icicle" ? (
                <PromptCompositionIcicle
                  root={parsed.root}
                  text={state.text}
                  malformed={parsed.malformed}
                  colors={icicleColors}
                  selectedId={selectedId}
                  onSelect={selectNode}
                />
              ) : (
                <div className="prompt">
                  {shown.map((block) => (
                    <PromptPart
                      key={`${block.kind}-${block.nodeId}`}
                      block={block}
                      format={format}
                      selectedId={selectedId}
                      collapsed={collapsed.has(block.nodeId)}
                      onToggleCollapse={toggleCollapse}
                    />
                  ))}
                </div>
              )}
            </Blueprint>

            <Blueprint
              style={{
                padding: "var(--space-3)",
                maxHeight: "70vh",
                overflow: "auto",
                gridColumn: columns.descriptionSpansRow ? "1 / -1" : undefined,
              }}
            >
              <div className="card-kicker" style={{ marginBottom: "var(--space-2)" }}>
                Component description
              </div>
              {!selectedEntry ? (
                <p className="text-muted" style={{ fontSize: 13, margin: 0 }}>
                  Select a section on the left to see what it does.
                </p>
              ) : (
                (() => {
                  const description = describeTag(selectedEntry.node.tagName, selectedEntry.node, selectedEntry.label);
                  return (
                    <div style={{ display: "flex", flexDirection: "column", gap: "var(--space-2)" }}>
                      {breadcrumb && (
                        <nav aria-label="Breadcrumb">
                          <ol className="prompt-breadcrumb">
                            {breadcrumb.map((name, index) => (
                              <li key={index}>{name}</li>
                            ))}
                          </ol>
                        </nav>
                      )}
                      <div className="card-title" style={{ fontSize: 15 }}>
                        {selectedEntry.label}
                      </div>
                      {selectedBlock && (
                        <p className="text-muted" style={{ fontSize: 12, margin: 0 }}>
                          {selectedBlock.tag ?? "untagged"} · {selectedBlock.size}
                        </p>
                      )}
                      <p style={{ fontSize: 13, margin: 0 }}>{description.description}</p>
                      <span
                        className={`tag ${description.sourced ? "tag-accent" : "tag-outline"}`}
                        style={{ alignSelf: "flex-start" }}
                      >
                        {description.sourced ? "Sourced" : "Not independently sourced"}
                      </span>
                      {description.sourceUrls.length > 0 && (
                        <ul style={{ margin: 0, paddingLeft: "var(--space-4)", fontSize: 11 }}>
                          {description.sourceUrls.map((url) => (
                            <li key={url} className="text-muted">
                              {url}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })()
              )}
            </Blueprint>
          </div>
          </>
        )}
      </AsyncView>
    </div>
  );
}
