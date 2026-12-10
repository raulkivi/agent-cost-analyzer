// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { createContext, useContext, type ReactNode } from "react";
import { currentApiClient, type ApiClient } from "./api-client.js";

// Without a provider, the client over the transport main.tsx installed: the
// shell needs no wrapper, and the tests that fake fetch keep working.
const ApiClientContext = createContext<ApiClient>(currentApiClient);

export function ApiClientProvider({ client, children }: { client: ApiClient; children: ReactNode }) {
  return <ApiClientContext.Provider value={client}>{children}</ApiClientContext.Provider>;
}

// The API client a feature or shared hook calls; narrow it to the
// interface it uses where it is passed on.
export function useApiClient(): ApiClient {
  return useContext(ApiClientContext);
}
