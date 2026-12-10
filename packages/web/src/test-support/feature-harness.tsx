// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
// Mounts one feature folder without the App (Ledger v2 phase 3), over the
// two seams the architecture plan names: an in-memory route and an
// in-memory transport. It composes what the shell composes for a feature:
// the route control and the open session the route names, and nothing else.
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import type { Session } from "@agent-cost-analyzer/domain";
import { createApiClient } from "../api-client/api-client.js";
import { ApiClientProvider } from "../api-client/api-context.js";
import { InMemoryTransport, type InMemoryAnswers } from "../api-client/in-memory-transport.js";
import { MemoryRouteSource } from "../routes/memory-route-source.js";
import { RouteProvider } from "../routes/route-context.js";
import { useRoute } from "../routes/use-route.js";
import { useRouteSession, type RouteSession } from "../state/use-route-session.js";

export interface FeatureOptions {
  // Where the in-memory route starts, e.g. "#/analyze/session/s1".
  hash: string;
  // The in-memory backend: an answer per API method.
  answers: InMemoryAnswers;
  // The Learn scenarios, as the shell's list loads them; null until loaded.
  scenarios?: readonly Session[] | null;
}

export function renderFeature(feature: (open: RouteSession) => ReactNode, { hash, answers, scenarios = null }: FeatureOptions) {
  const source = new MemoryRouteSource(hash);
  const transport = new InMemoryTransport(answers);
  const notices: string[] = [];
  const errors: string[] = [];
  function Shell() {
    const control = useRoute(source, { capabilities: null });
    const open = useRouteSession({
      route: control.route,
      providerReady: true,
      scenarios,
      simulationModelId: undefined,
      correct: control.correct,
      notice: (text) => notices.push(text),
      onError: (message) => errors.push(message),
    });
    return <RouteProvider control={control}>{feature(open)}</RouteProvider>;
  }
  const user = userEvent.setup();
  const view = render(
    <ApiClientProvider client={createApiClient(transport)}>
      <Shell />
    </ApiClientProvider>,
  );
  return { source, transport, notices, errors, user, ...view };
}
