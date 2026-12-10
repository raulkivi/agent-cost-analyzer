// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { RouteSource } from "./route-source.js";

// Session history kept in memory: for tests, and for a host whose page has no
// address bar of its own. Back and forward apply at once.
export class MemoryRouteSource implements RouteSource {
  private readonly stack: string[];
  private position = 0;
  private readonly listeners = new Set<() => void>();

  constructor(initial = "") {
    this.stack = [initial];
  }

  get entries(): readonly string[] {
    return [...this.stack];
  }

  get length(): number {
    return this.stack.length;
  }

  current(): string {
    return this.stack[this.position]!;
  }

  canGoBack(): boolean {
    return this.position > 0;
  }

  push(hash: string): void {
    this.stack.splice(this.position + 1, this.stack.length, hash);
    this.position = this.stack.length - 1;
    this.notify();
  }

  replace(hash: string): void {
    this.stack[this.position] = hash;
    this.notify();
  }

  back(): void {
    this.move(-1);
  }

  forward(): void {
    this.move(1);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private move(step: number): void {
    const next = this.position + step;
    if (next < 0 || next >= this.stack.length) return;
    this.position = next;
    this.notify();
  }

  private notify(): void {
    for (const listener of [...this.listeners]) listener();
  }
}
