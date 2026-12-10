// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { Coverage } from "./datum.js";

// The words for missing data, in one place so every chart and table says
// the same thing (design system, "Say what is missing").
export const UNKNOWN_TEXT = "unknown";
export const PARTLY_KNOWN_TEXT = "partly known";

// The nouns the charts count (turn, day, call, session) all take an "s".
const plural = (noun: string, count: number) => (count === 1 ? noun : `${noun}s`);

export function coverageText(coverage: Coverage, noun = "turn"): string {
  const { known, total } = coverage;
  if (total === 0) return `no ${plural(noun, 0)}`;
  if (known === total) return total === 1 ? `1 ${noun} known` : `all ${total} ${plural(noun, total)} known`;
  return `${known} of ${total} ${plural(noun, total)} known`;
}
