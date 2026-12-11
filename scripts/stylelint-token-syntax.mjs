// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// stylelint's color rules cannot skip a property, so this syntax drops custom-property
// declarations (`--name: value`) before the rules run. Token definitions legitimately hold
// literal colors; the same literal in an ordinary property is still reported.
import postcss from "postcss";

export default {
  parse(css, options) {
    const root = postcss.parse(css, options);
    root.walkDecls(/^--/, (declaration) => declaration.remove());
    return root;
  },
  stringify: postcss.stringify,
};
