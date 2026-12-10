// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useEffect, useRef, useState } from "react";
import type { ConfigStatus, ConfigWarning } from "@agent-cost-analyzer/domain";
import { useApiClient } from "../../api-client/api-context.js";
import type { ConfigStatusApi } from "../../api-client/api-client.js";

export interface ConfigStatusState {
  warnings: ConfigWarning[];
  retentionThreshold: number | undefined;
  // The warning banner: shown at first, dismissed, and brought back by the
  // header's Config button.
  bannerShown: boolean;
  showBanner(): void;
  dismissBanner(): void;
  changeRetentionThreshold(value: number): void;
}

// The Copilot logging settings' status and the retention threshold: loaded
// once, and again whenever the host says the settings changed (the
// extension's configChanged event; the standalone app's HTTP transport never
// sends one). The banner's state is held here because the shell calls this
// hook, so it outlives a switch of view. A failed call goes to the shell's
// error line.
export function useConfigStatus(onError: (message: string) => void): ConfigStatusState {
  const api: ConfigStatusApi = useApiClient();
  const [warnings, setWarnings] = useState<ConfigWarning[]>([]);
  const [retentionThreshold, setRetentionThreshold] = useState<number | undefined>(undefined);
  const [bannerShown, setBannerShown] = useState(true);
  const report = useRef(onError);
  report.current = onError;

  const take = (status: ConfigStatus) => {
    setWarnings(status.warnings);
    setRetentionThreshold(status.minRetainedSessionLogsThreshold);
  };

  useEffect(() => {
    function load(): void {
      api
        .getConfigStatus()
        .then((status) => {
          setWarnings(status.warnings);
          setRetentionThreshold(status.minRetainedSessionLogsThreshold);
        })
        .catch((error: Error) => report.current(error.message));
    }
    load();
    return api.onConfigChanged(load);
  }, [api]);

  return {
    warnings,
    retentionThreshold,
    bannerShown,
    showBanner: () => setBannerShown(true),
    dismissBanner: () => setBannerShown(false),
    changeRetentionThreshold: (value) => {
      api
        .setRetentionThreshold(value)
        .then(take)
        .catch((error: Error) => report.current(error.message));
    },
  };
}
