# PromptPart

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

One part of a system prompt: a category rail in the margin, a heading with the literal tag and size, and the text in Readable or Raw form.

- **Color marks the category, in the margin only.** The rail is `size-rail` wide in a `color-prompt-*` color. Nothing is tinted behind the text, so it keeps full contrast.
- **Heading:** friendly name, then the literal tag in muted monospace (`<toolUseInstructions>`), then size on the right. Untagged text is labeled "untagged".
- **Readable** (default) sets each instruction as a paragraph in the `reading` style, at most 76 characters wide. **Raw** shows the exact text in monospace with opening and closing tags in bold. Tags are never colored: series colors don't carry text.
- **Subparts** keep the parent's color. Each level adds an inner rail (`size-rail-nested`, inset by `space-6`) and a slightly smaller heading. The list and the text show three levels; deeper tags stay inside their level-three ancestor.
- **A parent shows total and own size** ("≈ 780 tok total · 180 own") and has a Collapse button, which hides its subparts and keeps the total.
- **Document order is kept.** A parent's text after its subparts appears there, labeled "…, continued after its subparts".
- **Selection:** the selected heading takes `color-accent-tint`, and every block inside the selected part carries a 3px `color-accent` bar on the right edge.
- The description panel shows the breadcrumb (category › parent › part), the tag, the size and whether the description is sourced.

Maps to: the text pane of `SystemPromptInspector.tsx` and `lib/system-prompt-menu.ts` (which today cycles eight colors per section and tints the text).
