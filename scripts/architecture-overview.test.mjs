// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 7, task 7.1: keeps docs/architecture.md a short overview that stays linked to the
// decision records, the five required diagram types and the sections of docs/architecture-reference.md.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const docs = path.join(root, "docs");
const overviewPath = path.join(docs, "architecture.md");
const referencePath = path.join(docs, "architecture-reference.md");
const MAX_LINES = 250;

// One image per diagram type that AGENTS.md requires; the file name is the evidence the type is embedded.
const REQUIRED_DIAGRAMS = [
  { type: "system context", file: "1-system-summary.drawio.svg" },
  { type: "container/component", file: "4-0-packages-and-dependencies.drawio.svg" },
  { type: "sequence", file: "6-2-2-vs-code-provider-flow.drawio.svg" },
  { type: "domain model", file: "5-turn-inspector-round-usage.drawio.svg" },
  { type: "data flow", file: "6-2-1-provider-neutral-ingestion.drawio.svg" },
];

const overview = () => fs.readFileSync(overviewPath, "utf8");

// GitHub's heading anchors: lower case, markup and punctuation dropped, spaces to hyphens, repeats suffixed.
export function headingAnchors(markdown) {
  const seen = new Map();
  const anchors = new Set();
  let inFence = false;
  for (const line of markdown.split("\n")) {
    if (/^\s*```/.test(line)) inFence = !inFence;
    const match = !inFence && /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (!match) continue;
    const base = match[1]
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[`*_~]/g, (c) => (c === "_" ? "_" : ""))
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_\- ]/gu, "")
      .replace(/ /g, "-");
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    anchors.add(count === 0 ? base : `${base}-${count}`);
  }
  return anchors;
}

// Cuts HTML comments by position, not by pattern: a pattern can leave a
// new "<!--" behind when comments are malformed or nested.
function withoutComments(markdown) {
  let out = "";
  let at = 0;
  for (;;) {
    const open = markdown.indexOf("<!--", at);
    if (open === -1) return out + markdown.slice(at);
    out += markdown.slice(at, open);
    const close = markdown.indexOf("-->", open + 4);
    if (close === -1) return out;
    at = close + 3;
  }
}

function targets(markdown) {
  const stripped = withoutComments(markdown.replace(/```[\s\S]*?```/g, ""));
  return [...stripped.matchAll(/(!?)\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map((m) => ({ image: m[1] === "!", url: m[2] }));
}

test("the overview fits on a few screens", () => {
  assert.ok(fs.existsSync(overviewPath), "docs/architecture.md must exist");
  const lines = overview().replace(/\n$/, "").split("\n").length;
  assert.ok(lines <= MAX_LINES, `docs/architecture.md has ${lines} lines, the limit is ${MAX_LINES}`);
});

test("the overview links to every decision record", () => {
  const text = overview();
  const records = fs
    .readdirSync(path.join(docs, "decisions"))
    .filter((name) => name.endsWith(".md") && name !== "README.md");
  assert.ok(records.length > 0);
  const missing = records.filter((name) => !text.includes(`](decisions/${name})`));
  assert.deepEqual(missing, []);
});

test("the overview embeds one image for each required diagram type", () => {
  const images = targets(overview()).filter((t) => t.image).map((t) => path.basename(t.url));
  const missing = REQUIRED_DIAGRAMS.filter((d) => !images.includes(d.file)).map((d) => `${d.type}: ${d.file}`);
  assert.deepEqual(missing, []);
});

test("every relative link and image in the overview resolves", () => {
  const broken = [];
  for (const { url } of targets(overview())) {
    if (/^(https?:|mailto:)/.test(url)) continue;
    const [file] = url.split("#");
    if (file && !fs.existsSync(path.resolve(docs, decodeURI(file)))) broken.push(url);
  }
  assert.deepEqual(broken, []);
});

test("every anchor the overview uses in the reference exists as a heading", () => {
  const anchors = headingAnchors(fs.readFileSync(referencePath, "utf8"));
  const used = targets(overview())
    .map((t) => t.url)
    .filter((url) => url.startsWith("architecture-reference.md#"))
    .map((url) => url.split("#")[1]);
  assert.ok(used.length > 0, "the overview should link to sections of the reference");
  assert.deepEqual(used.filter((anchor) => !anchors.has(anchor)), []);
});
