// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { beforeEach, describe, expect, it } from "vitest";
import { memoryViewStateStorage } from "../state/view-state-storage.js";
import { hostRouting } from "./host-routing.js";
import { MemoryRouteSource } from "./memory-route-source.js";

describe("hostRouting", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", window.location.pathname);
  });

  it("the webview has no address bar, so its route lives in memory and starts empty", () => {
    window.history.replaceState(null, "", "#/analyze/audit");
    const { routeSource } = hostRouting({ inWebview: true, window, storage: memoryViewStateStorage() });
    expect(routeSource).toBeInstanceOf(MemoryRouteSource);
    expect(routeSource.current()).toBe("");
    routeSource.push("#/analyze");
    expect(window.location.hash).toBe("#/analyze/audit");
  });

  it("the standalone app's route is the address bar's hash", () => {
    window.history.replaceState(null, "", "#/analyze/audit");
    const { routeSource } = hostRouting({ inWebview: false, window, storage: memoryViewStateStorage() });
    expect(routeSource.current()).toBe("#/analyze/audit");
    routeSource.push("#/analyze");
    expect(window.location.hash).toBe("#/analyze");
  });

  it("only the webview, which has no browser Back, asks for the app's own Back control", () => {
    expect(hostRouting({ inWebview: true, window, storage: memoryViewStateStorage() }).backControl).toBe(true);
    expect(hostRouting({ inWebview: false, window, storage: memoryViewStateStorage() }).backControl).toBe(false);
  });

  it.each([true, false])("both keep the last route in the host's storage (webview: %s)", (inWebview) => {
    const storage = memoryViewStateStorage();
    expect(hostRouting({ inWebview, window, storage }).lastRouteStorage).toBe(storage);
  });
});
