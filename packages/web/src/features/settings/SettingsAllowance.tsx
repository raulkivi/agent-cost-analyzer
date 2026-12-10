// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { useApiClient } from "../../api-client/api-context.js";
import type { AllowanceApi } from "../../api-client/api-client.js";
import { MonthlyAllowance } from "../../components/allowance/MonthlyAllowance.js";

// The header's monthly allowance gauge and its dialogs, over the provided API
// client. The shell mounts it in Analyze mode, where the product has one.
export function SettingsAllowance({ narrow }: { narrow: boolean }) {
  const api: AllowanceApi = useApiClient();
  return <MonthlyAllowance narrow={narrow} api={api} />;
}
