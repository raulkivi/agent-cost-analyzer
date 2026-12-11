// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// The ledger theme's fonts (https://github.com/raulkivi/agent-cost-analyzer/blob/5d430c726b7c/docs/plans/dense-ledger-ui.md D3, and migration step 6 of
// docs/plans/ledger-v2/design-system/migration.md), bundled with the app
// (vscode-extension.md G12, constraint 1: no network call, so no Google
// Fonts): IBM Plex Sans for the UI and figures, IBM Plex Mono for
// identifiers and payloads, Source Serif 4 for prose. Only the weights
// theme.css uses and the Latin subset, to keep the bundle small; other
// scripts fall back to the system fonts in each stack. Licenses in
// THIRD-PARTY-NOTICES.md. The extension build leaves these out
// (vite-plugins/omit-modules.ts), since the webview uses the editor's font.
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/source-serif-4/latin-400.css";
import "@fontsource/source-serif-4/latin-600.css";
