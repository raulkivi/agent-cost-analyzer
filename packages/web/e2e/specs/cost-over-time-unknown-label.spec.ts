// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { chooseDashboardView, expect, openDashboard, test } from "../support/app-fixture.js";

// Cost over time draws a period with unknown cost as a dashed box in its
// project's lane, with the word "unknown" beside it. The word once sat across
// the box's side borders (the box is narrower than the word). It must be
// either fully inside the box or clear of its border, inside the chart, and
// clear of the price-change lines.
for (const width of [1440, 360]) {
  test(`the unknown label does not touch its gap box border at ${width}px`, async ({ page, app }) => {
    await page.setViewportSize({ width, height: 900 });
    await openDashboard(page, app.baseURL);
    // Below 700px the view row is a select, not tabs.
    const select = page.getByRole("combobox", { name: "Dashboard view" });
    if (await select.isVisible()) await select.selectOption({ label: "Cost over time" });
    else await chooseDashboardView(page, "Cost over time");
    const gaps = page.locator("svg g[data-unknown]");
    await expect(gaps.first()).toBeVisible();
    const boxes = await gaps.evaluateAll((groups) =>
      groups.map((group) => {
        const rect = group.querySelector("rect")!.getBoundingClientRect();
        const text = group.querySelector("text")!.getBoundingClientRect();
        const svg = (group as SVGGElement).ownerSVGElement!.getBoundingClientRect();
        return { rect: { l: rect.left, r: rect.right, t: rect.top, b: rect.bottom }, text: { l: text.left, r: text.right, t: text.top, b: text.bottom }, svg: { l: svg.left, r: svg.right, t: svg.top, b: svg.bottom } };
      }),
    );
    expect(boxes.length).toBeGreaterThan(0);
    // The price-change lines run the plot's full height, so one inside the word's width crosses it.
    const markerXs = await page.locator("svg line[data-marker]").evaluateAll((lines) => lines.map((line) => line.getBoundingClientRect().left));
    expect(markerXs.length).toBeGreaterThan(0);
    for (const { rect, text, svg } of boxes) {
      const inside = text.l >= rect.l + 1 && text.r <= rect.r - 1 && text.t >= rect.t + 1 && text.b <= rect.b - 1;
      const clear = text.r <= rect.l - 1 || text.l >= rect.r + 1 || text.b <= rect.t - 1 || text.t >= rect.b + 1;
      expect(inside || clear, JSON.stringify({ rect, text })).toBe(true);
      for (const x of markerXs) expect(x < text.l - 1 || x > text.r + 1, JSON.stringify({ text, marker: x })).toBe(true);
      expect(text.l).toBeGreaterThanOrEqual(svg.l);
      expect(text.r).toBeLessThanOrEqual(svg.r);
      expect(text.t).toBeGreaterThanOrEqual(svg.t);
      expect(text.b).toBeLessThanOrEqual(svg.b);
    }
  });
}
