# prompt-rewrite

A Claude Code mod that rewrites your prompt draft before it is sent. End a draft with a marker and press Enter: the submission is intercepted, a configured model rewrites the draft, and the rewritten text is placed back in the prompt box for you to review — nothing is sent until you press Enter again.

## Markers

- `rwa` — tidy up: fix typos, reorder, split into lists; never adds content.
- `rwb` — enhance: rewrite the draft into an engineering prompt, injecting enhancements where their signals hit.
- `rwu` — undo: restore the previous draft (up to 5 steps back).
- `rwc` — cancel the rewrite in flight.

With `auto` set to `level-a` or `level-b`, unmarked drafts are rewritten without a marker (results still fill the box for review). Short acknowledgements, `/` or `!` commands, code fences and drafts dominated by URLs/paths/JSON/stack traces pass through, and the first submission after an `rwu` restore is never re-rewritten.

Rewrites report their phase (calling the model, filling the box) as transient status toasts; nothing is drawn in the interface otherwise.

## Setup

Install from a marketplace that lists this plugin, or run `claude --plugin-dir plugins/prompt-rewrite`. Rewrites run on the `haiku` alias, which follows `ANTHROPIC_DEFAULT_HAIKU_MODEL`; configure `auto`, `style`, `timeoutMs` and `sensitivePatterns` via `/config`. Secrets matching the built-in patterns or your `sensitivePatterns` are masked as `<<SECRET_n>>` placeholders before any model call.

`rwb` reads `~/.claude/REWRITE.md`, the project's `REWRITE.md`, `~/.claude/CLAUDE.md` and the project's `CLAUDE.md` (each optional), injecting them as cached system context — `REWRITE_RULES` (rewrite preferences) outrank `USER_RULES` (general conventions).
