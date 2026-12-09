// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useCallback, useEffect, useRef, useState } from "react";
import type { LogProviderDescriptor } from "@agent-cost-analyzer/domain";
import { fetchLogProviderStatus, setActiveLogProvider } from "../api-client/log-providers.js";

// Analyze mode's default provider until GET /api/log-providers resolves;
// matches the server registry's own default (app-settings.ts).
const DEFAULT_PROVIDER_ID = "vscode";

export interface LogProviders {
  // "failed" when the status could not be read (an older server): the app
  // then reads whichever provider the server has active, as it always did.
  status: "loading" | "ready" | "failed";
  providers: LogProviderDescriptor[];
  // The server's active provider, the one GET /api/sessions reads.
  activeProviderId: string;
  // A switch under way, and the last switch that did not take.
  pendingProviderId?: string;
  failedProviderId?: string;
}

// The log providers and the server's active one. choose() asks the server to
// switch; when switches overlap, only the latest one's answer is applied.
export function useLogProviders(onError: (message: string) => void): LogProviders & { choose(id: string): void } {
  const [state, setState] = useState<LogProviders>({ status: "loading", providers: [], activeProviderId: DEFAULT_PROVIDER_ID });
  const latestRequest = useRef(0);
  const reportError = useRef(onError);
  reportError.current = onError;

  useEffect(() => {
    let stale = false;
    fetchLogProviderStatus()
      .then((status) => {
        if (stale) return;
        setState((current) => ({ ...current, status: "ready", providers: status.providers, activeProviderId: status.activeProviderId }));
      })
      .catch((error: Error) => {
        if (stale) return;
        setState((current) => ({ ...current, status: "failed" }));
        reportError.current(error.message);
      });
    return () => {
      stale = true;
    };
  }, []);

  const choose = useCallback((id: string) => {
    const request = ++latestRequest.current;
    setState((current) => ({ ...current, pendingProviderId: id, failedProviderId: undefined }));
    setActiveLogProvider(id)
      .then((status) => {
        if (request !== latestRequest.current) return;
        setState({
          status: "ready",
          providers: status.providers,
          activeProviderId: status.activeProviderId,
          failedProviderId: status.activeProviderId === id ? undefined : id,
        });
      })
      .catch((error: Error) => {
        if (request !== latestRequest.current) return;
        setState((current) => ({ ...current, pendingProviderId: undefined, failedProviderId: id }));
        reportError.current(error.message);
      });
  }, []);

  return { ...state, choose };
}
