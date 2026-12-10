// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { ViewStatePersistence } from "../api-client/transport.js";
import {
  localViewStateStorage,
  webviewViewStateStorage,
  type KeyValueStore,
  type ViewStateStorage,
} from "../state/view-state-storage.js";

// A webview's getState/setState: the state is copied on the way in and out,
// as the extension host's serialization does, and it survives a rebuild of
// the page when the test keeps the persistence.
export function fakeWebviewState(): ViewStatePersistence {
  let state: unknown;
  return {
    getState: () => (state === undefined ? undefined : structuredClone(state)),
    setState: (next) => {
      state = structuredClone(next);
    },
  };
}

export function fakeLocalStore(): KeyValueStore {
  const values = new Map<string, string>();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value) };
}

export interface RouteHost {
  name: string;
  // Whether the app shows its own Back button (hostRouting's backControl).
  backControl: boolean;
  // A fresh storage of the last route, as the host's main.tsx would inject.
  storage(): ViewStateStorage;
}

// The hosts the route behaviors hold in (task 2.3).
export const ROUTE_HOSTS: readonly RouteHost[] = [
  { name: "standalone", backControl: false, storage: () => {
      const store = fakeLocalStore();
      return localViewStateStorage(() => store);
    },
  },
  { name: "webview", backControl: true, storage: () => webviewViewStateStorage(fakeWebviewState()) },
];
