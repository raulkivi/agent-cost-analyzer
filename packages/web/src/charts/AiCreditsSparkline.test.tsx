// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { makeTurn } from "../test-support/turn-fixture.js";
import { AiCreditsSparkline } from "./AiCreditsSparkline.js";

describe("AiCreditsSparkline", () => {
  it("renders a path connecting every turn with a known AI Credits value", () => {
    const turns = [
      makeTurn({ index: 0, usage: { ...makeTurn().usage, costAiCredits: { known: true, value: 0.01 } } }),
      makeTurn({ index: 1, usage: { ...makeTurn().usage, costAiCredits: { known: true, value: 0.05 } } }),
      makeTurn({ index: 2, usage: { ...makeTurn().usage, costAiCredits: { known: true, value: 0.02 } } }),
    ];

    render(<AiCreditsSparkline turns={turns} />);

    const path = screen.getByTestId("ai-credits-sparkline-path");
    expect(path.getAttribute("d")).toBeTruthy();
    expect(screen.getByRole("img", { name: "AI Credits sparkline" })).toBeInTheDocument();
  });

  // Step 10.17 G7 (check 1.8): a hard-coded green was 2.9:1 on a light page;
  // the identity colour is validated at 3:1 or more in every theme.
  it("draws the line in the first series colour, which reaches 3:1 in every theme", () => {
    const turns = [
      makeTurn({ index: 0, usage: { ...makeTurn().usage, costAiCredits: { known: true, value: 0.01 } } }),
      makeTurn({ index: 1, usage: { ...makeTurn().usage, costAiCredits: { known: true, value: 0.05 } } }),
    ];

    render(<AiCreditsSparkline turns={turns} />);

    expect(screen.getByTestId("ai-credits-sparkline-path")).toHaveAttribute("stroke", "var(--color-series-1)");
  });

  // W01: with the rule, a turn with known credits is drawn whatever the others
  // are; the text stays only when no turn is known.
  it("shows a fallback instead of a line only when no turn has a known AI Credits value", () => {
    const turns = [
      makeTurn({ index: 0, usage: { ...makeTurn().usage, costAiCredits: { known: false, reason: "no data" } } }),
      makeTurn({ index: 1, usage: { ...makeTurn().usage, costAiCredits: { known: false, reason: "no data" } } }),
    ];

    render(<AiCreditsSparkline turns={turns} />);

    expect(screen.getByTestId("ai-credits-sparkline-empty")).toBeInTheDocument();
    expect(screen.queryByTestId("ai-credits-sparkline-path")).not.toBeInTheDocument();
  });

  it("draws one known turn as a dot, not as not enough data", () => {
    const turns = [
      makeTurn({ index: 0, usage: { ...makeTurn().usage, costAiCredits: { known: true, value: 0.01 } } }),
      makeTurn({ index: 1, usage: { ...makeTurn().usage, costAiCredits: { known: false, reason: "no data" } } }),
    ];

    const { container } = render(<AiCreditsSparkline turns={turns} />);

    expect(screen.queryByTestId("ai-credits-sparkline-empty")).not.toBeInTheDocument();
    expect(container.querySelectorAll("[data-dot]")).toHaveLength(1);
    expect(screen.getByRole("img", { name: "AI Credits sparkline, 1 turn unknown" })).toBeInTheDocument();
  });

  it("breaks the line at an unknown turn: one path per run and a gap marker where the turn is", () => {
    const known = (index: number, value: number) => makeTurn({ index, usage: { ...makeTurn().usage, costAiCredits: { known: true, value } } });
    const turns = [known(0, 1), known(1, 2), makeTurn({ index: 2, usage: { ...makeTurn().usage, costAiCredits: { known: false, reason: "no data" } } }), known(3, 2), known(4, 3)];

    const { container } = render(<AiCreditsSparkline turns={turns} />);

    expect(screen.getAllByTestId("ai-credits-sparkline-path")).toHaveLength(2);
    expect(container.querySelectorAll("[data-unknown]")).toHaveLength(1);
  });

  // Step 10.11: SVG text without a fill is painted black, unreadable on a
  // dark theme; the caption takes the theme's muted text colour.
  it("paints the no-data caption in the theme's muted text color", () => {
    render(<AiCreditsSparkline turns={[makeTurn({ index: 0, usage: { ...makeTurn().usage, costAiCredits: { known: false, reason: "no data" } } })]} />);

    expect(screen.getByTestId("ai-credits-sparkline-empty")).toHaveAttribute("fill", "var(--color-text-muted)");
  });

  it("offers every turn's AI Credits as a table, rounded to 2 places, unknown as unknown", () => {
    const turns = [
      makeTurn({ index: 0, usage: { ...makeTurn().usage, costAiCredits: { known: true, value: 0.0149 } } }),
      makeTurn({ index: 1, usage: { ...makeTurn().usage, costAiCredits: { known: false, reason: "no data" } } }),
      makeTurn({ index: 2, usage: { ...makeTurn().usage, costAiCredits: { known: true, value: 1 } } }),
    ];
    render(<AiCreditsSparkline turns={turns} />);
    const toggle = screen.getByRole("button", { name: "View as table" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-pressed", "true");
    const table = screen.getByRole("table", { name: "AI Credits per turn" });
        const cells = within(table).getAllByRole("cell").map((c) => c.textContent);
    // The unknown turn's reason is the table's Note column (charts-core.md §4).
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Turn", "AI Credits", "Note"]);
    expect(cells).toEqual(["0.01", "", "unknown", "no data", "1.00", ""]);
  });

  it("keeps the sparkline's own label while the chart shows", () => {
    render(<AiCreditsSparkline turns={[makeTurn({ index: 0 }), makeTurn({ index: 1 })]} />);
    expect(screen.getByRole("img", { name: "AI Credits sparkline" })).toBeInTheDocument();
  });
});
