// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

export interface Rule {
  selectors: string[];
  declarations: [string, string][];
}

// Same flat-stylesheet reader as the other theme tests and the MCP Apps
// css-vars helper: comments stripped, one level of `selector { declarations }`.
export function parseRules(css: string): Rule[] {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  return [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => {
    const declarations: [string, string][] = [];
    for (const declaration of match[2]!.split(";")) {
      const colon = declaration.indexOf(":");
      if (colon > 0) declarations.push([declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim()]);
    }
    return { selectors: match[1]!.split(",").map((selector) => selector.trim()), declarations };
  });
}

/** Custom properties declared by rules that list `selector` exactly. */
export function declaredCustomProperties(css: string, selector: string): Set<string> {
  return new Set(declaredValues(css, selector).keys());
}

/** Custom property values declared by rules that list `selector` exactly; the last one wins. */
export function declaredValues(css: string, selector: string): Map<string, string> {
  const entries = parseRules(css)
    .filter((rule) => rule.selectors.includes(selector))
    .flatMap((rule) => rule.declarations)
    .filter(([name]) => name.startsWith("--"));
  return new Map(entries);
}

/**
 * Declarations (custom properties excluded) of every rule that lists `selector`
 * exactly, in source order; a later declaration of a property replaces an earlier one.
 * Class-contract tests read the component section of theme.css with it.
 */
export function declaredProperties(css: string, selector: string): Map<string, string> {
  const entries = parseRules(css)
    .filter((rule) => rule.selectors.includes(selector))
    .flatMap((rule) => rule.declarations)
    .filter(([name]) => !name.startsWith("--"));
  return new Map(entries);
}
