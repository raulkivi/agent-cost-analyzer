// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { known, waterfall } from "@agent-cost-analyzer/charts-core";
import { formatAmount } from "../lib/cost/cost-format.js";
import { WaterfallChart } from "./Waterfall.js";

// Phase 15 step 15.10 (plan §11.4; board 3): the price-versus-usage
// waterfall. Each step carries its signed amount as text, increases and
// decreases use the cost-direction roles plus the sign (never color alone), and
// "View as table" gives the same figures.

const model = waterfall({
  title: "Why cost changed: Aug 2026 to Oct 2026",
  unit: "AI_CREDITS",
  stepLabel: "Step",
  valueLabel: "AI Credits",
  steps: [
    { key: "a", label: "Aug 2026", kind: "total", datum: known(18240) },
    { key: "usage", label: "Usage", kind: "effect", datum: known(4130) },
    { key: "price", label: "Price", kind: "effect", datum: known(-1860) },
    { key: "mix", label: "Mix", kind: "effect", datum: known(610) },
    { key: "b", label: "Oct 2026", kind: "total", datum: known(21120) },
  ],
});

const themeCss = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "theme.css"), "utf-8");

function renderChart() {
  return render(<WaterfallChart model={model} format={(value) => formatAmount(value, "AI_CREDITS")} />);
}

describe("Waterfall", () => {
  it("names the whole walk in the image's accessible name", () => {
    renderChart();
    expect(screen.getByRole("img")).toHaveAccessibleName(
      "Why cost changed: Aug 2026 to Oct 2026. Aug 2026 18,240.00, usage +4,130.00, price −1,860.00, mix +610.00, Oct 2026 21,120.00 AI Credits.",
    );
  });

  it("draws one bar per step, marking increases and decreases, each labelled with its signed amount", () => {
    const { container } = renderChart();
    const bars = [...container.querySelectorAll("rect[data-step]")];
    expect(bars.map((bar) => [bar.getAttribute("data-step"), bar.getAttribute("data-kind")])).toEqual([
      ["a", "total"],
      ["usage", "increase"],
      ["price", "decrease"],
      ["mix", "increase"],
      ["b", "total"],
    ]);
    const labels = [...container.querySelectorAll("text[data-value]")].map((text) => text.textContent);
    expect(labels).toEqual(["18,240.00", "+4,130.00", "−1,860.00", "+610.00", "21,120.00"]);
  });

  it("floats an effect between the levels it moves between", () => {
    const { container } = renderChart();
    const usage = container.querySelector('rect[data-step="usage"]')!;
    const price = container.querySelector('rect[data-step="price"]')!;
    // The usage bar's top is price's top: both meet at 22,370.
    expect(usage.getAttribute("y")).toBe(price.getAttribute("y"));
  });

  it("gives the same figures as a table, with the effects summing to the change", async () => {
    renderChart();
    await userEvent.click(screen.getByRole("button", { name: "View as table" }));
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("row").map((row) => row.textContent)).toEqual([
      "StepAI Credits",
      "Aug 202618,240.00",
      "Usage+4,130.00",
      "Price−1,860.00",
      "Mix+610.00",
      "Oct 202621,120.00",
    ]);
  });

  it("writes a sign beside every effect and none beside a total", () => {
    const { container } = renderChart();
    const labels = Object.fromEntries([...container.querySelectorAll("text[data-value]")].map((text) => [text.getAttribute("data-value"), text.textContent]));
    expect(labels.usage).toMatch(/^\+/);
    expect(labels.price).toMatch(/^−/);
    expect(labels.mix).toMatch(/^\+/);
    expect(labels.a).not.toMatch(/^[+−]/);
    expect(labels.b).not.toMatch(/^[+−]/);
  });

  it("fills increases with cost-up and decreases with cost-down", () => {
    expect(themeCss).toMatch(/\.waterfall-increase \{ fill: var\(--color-cost-up\); \}/);
    expect(themeCss).toMatch(/\.waterfall-decrease \{ fill: var\(--color-cost-down\); \}/);
  });
});
