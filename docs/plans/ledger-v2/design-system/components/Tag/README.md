# Tag

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

A short, non-interactive label for a model, a state or an attachment. Text stays `color-text` on every tint, so a tag is always 4.5:1.

- `.tag-accent`: a model or provider name (with `.tag-code` for identifiers).
- `.tag-neutral`: facts like "usage: known" and attachments (`path · size`, or size alone when no path is captured).
- `.tag-rust`: something changed or cost more, such as "price changed".
- `.tag-outline`: known conditions that are not content ("encrypted"). A status tag adds a `size-dot` dot in a `color-status-*` mark color and always includes the word.
- Radius `radius-sm`. No emoji.

Maps to: `ui/Tag.tsx`, `ui/StatusTag.tsx`.
