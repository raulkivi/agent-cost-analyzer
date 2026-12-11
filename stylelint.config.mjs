// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Ledger v2 phase 5, migration step 4a. Only these two rules, so the lint stays a color check
// and not a general style gate; token definitions are exempted by the syntax (see the helper).
import tokenSyntax from "./scripts/stylelint-token-syntax.mjs";

export default {
  customSyntax: tokenSyntax,
  rules: {
    "color-no-hex": true,
    "function-disallowed-list": ["color-mix"],
  },
};
