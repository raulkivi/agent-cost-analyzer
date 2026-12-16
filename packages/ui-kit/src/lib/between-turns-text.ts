// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { formatAiCreditsValue } from "./format-ai-credits.js";

// The wording every surface shows for an Agent Host session's spend between
// turns: the amount in the AI Credits rule, then the reason the data carries.
export function betweenTurnsAmountText(aiCredits: number): string {
  return formatAiCreditsValue(aiCredits);
}

export function betweenTurnsNote(spend: { aiCredits: number; reason: string }): string {
  return `${betweenTurnsAmountText(spend.aiCredits)} AI Credits between turns. ${spend.reason}`;
}
