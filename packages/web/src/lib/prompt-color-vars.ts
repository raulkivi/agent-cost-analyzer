// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { PROMPT_CATEGORIES } from "./prompt-categories.js";

// The category colors the browser actually paints, for contrast math the
// CSS cannot do itself (label text on a fill). A token the page does not
// declare is left out, so the fill's own fallback applies, as it does in
// the painted color.
export function readPromptColorVars(element: Element): Record<string, string> {
  const style = getComputedStyle(element);
  const vars: Record<string, string> = {};
  for (const { token } of PROMPT_CATEGORIES) {
    const value = style.getPropertyValue(token).trim();
    if (value) vars[token] = value;
  }
  return vars;
}
