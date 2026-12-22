---
name: git-prune
description: 'Use this skill when the user wants to clean up stale local git branches whose upstream was deleted on the remote (branches marked [gone] in git branch -vv), including phrases like "清理分支", "删掉没用的分支" or "prune 一下". Also removes worktrees tied to those branches. Never touches trunk branches or branches without the [gone] marker.'
license: MIT
allowed-tools: shell(git:*), shell(awk:*), shell(grep:*), shell(sed:*)
---

# Branch cleanup (prune)

Delete local branches whose upstream branch was deleted on the remote (marked `[gone]` in `git branch -vv`), including any worktrees attached to them, with safety checks before every deletion.

## Workflow

**Follow these steps in order. Never skip the safety checks.**

### Step 1 — Refresh remote-tracking refs

```bash
git fetch --prune
```

This makes the `[gone]` markers accurate. Do not continue if the fetch fails (offline or auth problem) — report and stop.

### Step 2 — List candidates

```bash
git branch -vv
git worktree list
```

Collect the branches marked `[gone]`. Note the ones with a `+` prefix — they have attached worktrees. Skip and never propose for deletion:

- trunk branches (`main`, `master`, `develop`)
- the current branch (`*` marker)
- any branch NOT marked `[gone]`

If there are no candidates, report "no stale branches to clean" and stop.

### Step 3 — Safety check per candidate

For each candidate branch, check for commits that are not on any trunk branch:

```bash
git log --oneline main..<branch>     # or develop.. / master.. per the detected trunk
```

Split the candidates into two lists:

- **Safe**: no commits ahead of trunk (fully merged or empty) — can be deleted with `git branch -d`.
- **Unmerged**: has commits not on trunk — needs `git branch -D`, which discards those commits permanently.

### Step 4 — Confirm before deleting

Present both lists to the user:

- Safe list: how many branches, named.
- Unmerged list: each branch with its unmerged commit count and the commit subjects.

Ask for one confirmation covering the safe list, and a separate explicit confirmation for each unmerged branch. Only proceed with what the user approved. Never delete an unmerged branch without that branch's own confirmation.

### Step 5 — Remove worktrees, then delete

For each approved branch with an attached worktree (path differs from the main checkout):

```bash
git worktree remove --force <worktree-path>
```

Then delete the branches, preferring the safe form:

```bash
git branch -d <branch>   # safe list
git branch -D <branch>   # unmerged list, only after explicit confirmation
```

### Step 6 — Report

Summarize what was removed: branches, worktrees, and what was skipped (with reasons). If the user declined everything, report that nothing was deleted.

## Safety Rules

- Never delete trunk branches or the current branch.
- Never delete a branch that is not marked `[gone]`, even if the user listed it by name — tell them to delete it manually instead (it may be a local-only branch they still need).
- Never force delete (`-D`) without showing the unmerged commits first and getting a yes for that branch.
- Do not prune remote-tracking refs beyond `git fetch --prune`; `git remote prune` on a specific remote only if the user asks.
