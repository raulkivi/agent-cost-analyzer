// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Page } from "@playwright/test";

// The computed-style snapshot (Ledger v2 phase 5, step 3): for every element
// under <body>, the colors, font and corner/shadow values the cascade
// resolves to. It pins what a user sees while the stylesheet's custom
// properties are renamed or aliased, which no unit test over the CSS text
// can do (jsdom has no cascade of custom properties).

export const STYLE_PROPERTIES = [
  "color",
  "background-color",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "outline-color",
  "fill",
  "stroke",
  "font-family",
  "font-size",
  "border-radius",
  "box-shadow",
] as const;

// Element path (tag, classes and the position among same-tag siblings per
// level, joined by ">") to the values, in STYLE_PROPERTIES order.
export type ElementStyles = Record<string, string[]>;

interface PackedNode {
  s?: number;
  c?: Record<string, PackedNode>;
}

// Shared path prefixes and repeated value sets are stored once: a screen has
// thousands of elements but only a few hundred distinct looks.
export interface PackedStyles {
  styles: string[][];
  tree: PackedNode;
}

export function packStyles(flat: ElementStyles): PackedStyles {
  const styles: string[][] = [];
  const indexOf = new Map<string, number>();
  const tree: PackedNode = {};
  for (const [path, values] of Object.entries(flat)) {
    const key = JSON.stringify(values);
    let index = indexOf.get(key);
    if (index === undefined) {
      index = styles.length;
      styles.push(values);
      indexOf.set(key, index);
    }
    let node = tree;
    for (const segment of path.split(">")) {
      node.c ??= {};
      node = node.c[segment] ??= {};
    }
    node.s = index;
  }
  return { styles, tree };
}

export function unpackStyles(packed: PackedStyles): ElementStyles {
  const flat: ElementStyles = {};
  const walk = (node: PackedNode, prefix: string[]): void => {
    if (node.s !== undefined) flat[prefix.join(">")] = packed.styles[node.s]!;
    for (const [segment, child] of Object.entries(node.c ?? {})) walk(child, [...prefix, segment]);
  };
  walk(packed.tree, []);
  return flat;
}

// One line per difference, naming the element and the property.
export function diffStyles(expected: ElementStyles, actual: ElementStyles): string[] {
  const lines: string[] = [];
  for (const [path, values] of Object.entries(expected)) {
    const now = actual[path];
    if (!now) {
      lines.push(`${path} is gone`);
      continue;
    }
    STYLE_PROPERTIES.forEach((property, index) => {
      if (values[index] !== now[index]) lines.push(`${path} ${property}: expected ${values[index]}, got ${now[index]}`);
    });
  }
  for (const path of Object.keys(actual)) if (!(path in expected)) lines.push(`${path} is new`);
  return lines;
}

// Runs in the page. Written self-contained because Playwright serializes it.
export async function collectComputedStyles(page: Page): Promise<ElementStyles> {
  return page.evaluate((properties) => {
    const flat: Record<string, string[]> = {};
    const segmentOf = (element: Element): string => {
      const classes = (element.getAttribute("class") ?? "").split(/\s+/).filter(Boolean).join(".");
      const sameTag = [...(element.parentElement?.children ?? [])].filter((sibling) => sibling.tagName === element.tagName);
      return `${element.tagName.toLowerCase()}${classes ? `.${classes}` : ""}:${sameTag.indexOf(element) + 1}`;
    };
    const visit = (element: Element, prefix: string): void => {
      if (["SCRIPT", "STYLE"].includes(element.tagName)) return;
      const path = prefix ? `${prefix}>${segmentOf(element)}` : segmentOf(element);
      const computed = getComputedStyle(element);
      flat[path] = properties.map((property) => computed.getPropertyValue(property));
      for (const child of element.children) visit(child, path);
    };
    visit(document.body, "");
    return flat;
  }, [...STYLE_PROPERTIES]);
}
