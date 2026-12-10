// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { abortError } from "./abort.js";
import type { ApiMethodName, ApiTransport } from "./transport.js";

// A method's answer: a fixed value, or a function of the call's params that
// returns one (or a promise of one). Throw an ApiRequestError from the
// function to answer with a backend error, e.g. a 404.
export type InMemoryAnswers = Partial<Record<ApiMethodName, unknown>>;

export interface InMemoryCall {
  method: ApiMethodName;
  params: unknown;
}

// An ApiTransport over fixtures held in memory: for feature tests, which
// run without fetch, a server or the extension host (architecture-plan.md,
// dependency inversion). It passes the same contract as the HTTP and
// webview transports (transport-contract.ts), so api-client cannot tell it
// apart from them.
export class InMemoryTransport implements ApiTransport {
  // Every call, in order: what a test asserts instead of a fetch log.
  readonly calls: InMemoryCall[] = [];

  constructor(private readonly answers: InMemoryAnswers) {}

  async call<T>(method: ApiMethodName, params?: unknown, signal?: AbortSignal): Promise<T> {
    this.calls.push({ method, params });
    // A backend answers later, never in the caller's own turn.
    await Promise.resolve();
    if (signal?.aborted) throw abortError();
    if (!(method in this.answers)) throw new Error(`InMemoryTransport has no answer for ${method}`);
    const answer = this.answers[method];
    const pending = Promise.resolve(typeof answer === "function" ? (answer as (params: unknown) => unknown)(params) : answer);
    const value = await (signal ? untilAborted(pending, signal) : pending);
    // A copy, as a backend's JSON is: a caller cannot change the fixture.
    return (value === undefined ? value : structuredClone(value)) as T;
  }
}

function untilAborted<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(abortError());
    signal.addEventListener("abort", abort, { once: true });
    pending.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}
