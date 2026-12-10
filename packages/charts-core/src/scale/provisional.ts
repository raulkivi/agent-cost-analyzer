// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { BandLayout, BandOptions, LabelOptions, LinearScale, ScaleKit } from "./contract.js";

// TO BE REPLACED by task 4.1b (docs/plans/ledger-v2/charts-core.md §6).
// The smallest scale kit the columns-over-time layout needs, so the model
// can be built and tested first. The layouts validate their inputs before
// calling it, so it checks no bounds itself; its ticks are 1, 2 and 5 steps,
// close to but not always equal to d3's. Task 4.1b swaps the default kit in
// each layout for its modules and deletes this file.

function linearScale(domain: readonly [number, number], range: readonly [number, number]): LinearScale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  return {
    domain: [d0, d1],
    range: [r0, r1],
    map: (value) => (d0 === d1 ? (r0 + r1) / 2 : r0 + ((value - d0) / (d1 - d0)) * (r1 - r0)),
  };
}

// The smallest 1, 2 or 5 times a power of ten that is at least `raw`.
function roundStep(raw: number): number {
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((factor) => factor * magnitude).find((step) => step >= raw * (1 - 1e-9)) ?? 10 * magnitude;
}

// Integer multiples of the step, cleaned of binary noise (0.30000000000000004).
const clean = (value: number) => Number(value.toPrecision(12));

function niceDomain(start: number, stop: number, count = 10): [number, number] {
  if (start === stop || count <= 0) return [start, stop];
  const step = roundStep((stop - start) / count);
  if (!(step > 0)) return [start, stop];
  return [clean(Math.floor(start / step) * step), clean(Math.ceil(stop / step) * step)];
}

function ticks(start: number, stop: number, count: number): number[] {
  if (count <= 0) return [];
  if (start === stop) return [start];
  const step = roundStep((stop - start) / count);
  if (!(step > 0)) return [start];
  const first = Math.ceil(start / step - 1e-9);
  const last = Math.floor(stop / step + 1e-9);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => clean((first + index) * step));
}

function bandLayout({ count, width, minStep = 0, barFraction = 1, barInset = 0, minBar = 0, maxBar = Number.MAX_VALUE }: BandOptions): BandLayout {
  const step = count === 0 ? 0 : Math.max(minStep, width / count);
  const barWidth = Math.min(step, Math.max(minBar, Math.min(maxBar, step * barFraction - barInset)));
  const bands = Array.from({ length: count }, (_, index) => ({ x: index * step, width: step }));
  return { step, contentWidth: step * count, barWidth, bands, bars: bands.map((band) => ({ x: band.x + (step - barWidth) / 2, width: barWidth })) };
}

function thinLabels({ count, step, labelWidth = 0, maxLabels, keepLast = false }: LabelOptions): number[] {
  if (count <= 0) return [];
  const stride = Math.max(1, maxLabels === undefined ? 1 : Math.ceil(count / maxLabels), labelWidth > 0 && step > 0 ? Math.ceil(labelWidth / step) : 1);
  const last = count - 1;
  const picked: number[] = [];
  if (!keepLast) {
    for (let index = 0; index <= last; index += stride) picked.push(index);
    return picked;
  }
  for (let index = 0; index + stride <= last; index += stride) picked.push(index);
  picked.push(last);
  return picked;
}

export const provisionalScaleKit: ScaleKit = { linearScale, niceDomain, ticks, bandLayout, thinLabels };
