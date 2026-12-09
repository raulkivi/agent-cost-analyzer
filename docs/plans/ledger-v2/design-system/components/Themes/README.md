# Themes

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

The four themes of the standalone app, each drawn with the same tile, table, buttons, status tags and chart lines.

- **Light** (default with Auto): warm parchment. The everyday theme.
- **Dark:** navy canvas. Follows the OS under Auto.
- **Paper:** neutral white grounds and cool grays. For projectors, screenshots, docs and print, where parchment reads as a tint. Every meaning color is the same as Light or a touch stronger.
- **High contrast:** pure black, white text and edges, brightened meaning colors. Text reaches 7:1 and marks 4.5:1. Borders become visible lines, selection gains an outline, focus is a separate yellow, and chart series add dash patterns (`.series-dash-2` to `-4`).
- Themes change grounds, text and edges. They never change what a color means: slate blue is ours or selected, rust and blue are cost up and down, teal and crimson are a tool call's outcome.
- Set `data-theme` on `<html>`. Auto picks Light or Dark from the OS, and picks High contrast when the OS asks for more contrast (`prefers-contrast: more`). Paper is always a manual choice.
- VS Code and chat views ignore this setting and follow their host.

Maps to: `ColorModeSwitch.tsx` (moved into Settings) and the `html[data-color-mode]` blocks in `theme.css`.
