# Banner

**Last changed:** 2026-12-09 · **Source:** https://github.com/raulkivi/agent-cost-analyzer

A full-width message about the app's setup or a failure that blocks the current view.

- Info/config uses `color-accent-tint`, and errors use `color-danger-tint`. Title in `body` 600, detail in muted text, setting keys in `.mono`.
- The icon is 16px with a 1.5 stroke, in `color-accent-text` or `color-danger-text`, and the text always says what happened.
- Say what to do next in one sentence. Offer the fix as a button ("Fix", "Open setting") when the app can do it.
- Use `role="status"` for info and `role="alert"` for errors. At most one banner per view.

Maps to: `ConfigWarningBanner.tsx`, the async error view in `ui/AsyncView.tsx`.
