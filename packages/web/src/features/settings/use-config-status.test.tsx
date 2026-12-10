// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "../../api-client/api-client.js";
import { ApiClientProvider } from "../../api-client/api-context.js";
import { configStatus, loggingWarning } from "../../test-support/settings-expectations.js";
import { useConfigStatus } from "./use-config-status.js";

// A client with the config status calls only, and the host event it can fire.
function clientWith(status: ReturnType<typeof configStatus>) {
  const handlers = new Set<() => void>();
  const getConfigStatus = vi.fn().mockResolvedValue(status);
  const setRetentionThreshold = vi.fn();
  const client = { getConfigStatus, setRetentionThreshold, onConfigChanged: (handler: () => void) => (handlers.add(handler), () => void handlers.delete(handler)) } as unknown as ApiClient;
  const wrapper = ({ children }: { children: ReactNode }) => <ApiClientProvider client={client}>{children}</ApiClientProvider>;
  return { wrapper, getConfigStatus, setRetentionThreshold, fire: () => handlers.forEach((handler) => handler()), handlers };
}

describe("useConfigStatus", () => {
  it("loads the status on mount", async () => {
    const { wrapper } = clientWith(configStatus([loggingWarning]));
    const { result } = renderHook(() => useConfigStatus(() => undefined), { wrapper });

    await waitFor(() => expect(result.current.warnings).toEqual([loggingWarning]));
    expect(result.current.retentionThreshold).toBe(200);
    expect(result.current.bannerShown).toBe(true);
  });

  it("loads again when the host says the logging settings changed, and stops listening on unmount", async () => {
    const { wrapper, getConfigStatus, fire, handlers } = clientWith(configStatus());
    const { result, unmount } = renderHook(() => useConfigStatus(() => undefined), { wrapper });
    await waitFor(() => expect(result.current.retentionThreshold).toBe(200));

    act(() => fire());

    await waitFor(() => expect(getConfigStatus).toHaveBeenCalledTimes(2));
    unmount();
    expect(handlers.size).toBe(0);
  });

  it("dismisses and shows the banner again", async () => {
    const { wrapper } = clientWith(configStatus([loggingWarning]));
    const { result } = renderHook(() => useConfigStatus(() => undefined), { wrapper });
    await waitFor(() => expect(result.current.warnings).toHaveLength(1));

    act(() => result.current.dismissBanner());
    expect(result.current.bannerShown).toBe(false);
    act(() => result.current.showBanner());

    expect(result.current.bannerShown).toBe(true);
  });

  it("reports a failed load and a failed save with the error's message", async () => {
    const { wrapper, getConfigStatus, setRetentionThreshold } = clientWith(configStatus());
    getConfigStatus.mockRejectedValue(new Error("load failed"));
    setRetentionThreshold.mockRejectedValue(new Error("save failed"));
    const onError = vi.fn();
    const { result } = renderHook(() => useConfigStatus(onError), { wrapper });
    await waitFor(() => expect(onError).toHaveBeenCalledWith("load failed"));

    act(() => result.current.changeRetentionThreshold(300));

    await waitFor(() => expect(onError).toHaveBeenCalledWith("save failed"));
  });
});
