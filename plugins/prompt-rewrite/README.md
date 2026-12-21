# prompt-rewrite

A Claude Code mod that rewrites your prompt draft before it is sent. End a draft with a marker and press Enter: the submission is intercepted, a configured model rewrites the draft, and the rewritten text is placed back in the prompt box for you to review — nothing is sent until you press Enter again.

## Markers

- `rw1` — tidy up: fix typos, reorder, split into lists; never adds content.
- `rw2` — enhance: rewrite the draft into an engineering prompt, injecting enhancements where their signals hit.
- `rwu` — undo: restore the previous draft (up to 5 steps back).
- `rwc` — cancel the rewrite in flight.

Rewrites report their phase (calling the model, filling the box) as transient status toasts; nothing is drawn in the interface otherwise.

## Setup

Install from a marketplace that lists this plugin, or run `claude --plugin-dir plugins/prompt-rewrite`. Rewrites run on the `haiku` alias, which follows `ANTHROPIC_DEFAULT_HAIKU_MODEL`; configure `style`, `timeoutMs` and `sensitivePatterns` via `/config`. Secrets matching the built-in patterns or your `sensitivePatterns` are masked as `<<SECRET_n>>` placeholders before any model call.
