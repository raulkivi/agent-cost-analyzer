// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./fonts.js";
// Before theme.css: its declarations win every name the two files share, so
// the generated roles add names without changing a value (theme-roles.test.ts).
import "@agent-cost-analyzer/ui-kit/tokens.css";
import "./theme.css";
import "./theme-vscode.css";
import { App } from "./App.js";
import { setApiTransport } from "./api-client/current-transport.js";
import { selectTransport } from "./api-client/select-transport.js";
import { WebviewTransport } from "./api-client/webview-transport.js";
import { setHostCapabilities } from "./host/current-host-capabilities.js";
import { initColorMode, readSystemPreferences } from "./lib/color-mode.js";
import { initDensity } from "./lib/density.js";
import { createPerformanceMarks } from "./lib/performance-marks.js";
import { hostCapabilitiesFor } from "./host/host-capabilities.js";
import { hostRouting } from "./routes/host-routing.js";
import { setViewStateStorage } from "./state/current-view-state-storage.js";
import { viewStateStorageFor } from "./state/view-state-storage.js";

const container = document.getElementById("root");
if (!container) {
  throw new Error("Root container missing in index.html");
}

const transport = selectTransport(window);
setApiTransport(transport);
const hostCapabilities = hostCapabilitiesFor(transport);
setHostCapabilities(hostCapabilities);
// Before the first render, so there is no flash of the wrong scheme.
initColorMode(
  hostCapabilities.colorMode === true,
  document.documentElement,
  (() => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })(),
  readSystemPreferences(window.matchMedia?.bind(window)),
);
initDensity(hostCapabilities.colorMode === true, document.documentElement, (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})());
const viewStateStorage = viewStateStorageFor(transport, () => window.localStorage);
setViewStateStorage(viewStateStorage);
// The route and where the last one is kept (routes/host-routing.ts): the
// standalone app's views have URLs, and the VS Code webview, which has no
// address bar, keeps an in-memory route and restores the last one from its
// own state when the panel is shown again.
const routing = hostRouting({ inWebview: transport instanceof WebviewTransport, window, storage: viewStateStorage });
// The page's timing marks, also posted to the extension host when there is
// one (step 10.9's performance budgets).
const performanceMarks = createPerformanceMarks(globalThis.performance, (name, timeMs) =>
  transport.reportPerformanceMark?.(name, timeMs),
);

createRoot(container).render(
  <StrictMode>
    <App performanceMarks={performanceMarks} {...routing} />
  </StrictMode>,
);
