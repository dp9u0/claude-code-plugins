---
name: git-tidy
description: 'Use this skill when the user wants to tidy up the commit history of the current branch — squash scattered WIP commits into one clean conventional commit, including phrases like "整理一下提交", "把这些提交合并了" or "tidy 一下". Works on working branches only, never on trunk.'
license: MIT
allowed-tools: shell(git:*)
---

# Tidy the current branch's commits

Combine the scattered commits of the current branch into fewer, clean, conventional commits — typically one — so the branch is ready for a PR review.

## Red lines

- Only working branches: never run on a trunk branch (`main`, `master`, `develop`).
- Never rewrite commits that were already pushed without explicit consent: check the upstream first, and if pushed commits would be rewritten, say so and require a yes before any `--force-with-lease` push is even considered.
- Never discard changes: only `git reset --soft` — the working tree and index must keep every change.
- Offer a backup branch before rewriting.

## Workflow

**Follow these steps in order.**

### Step 1 — Determine the base

Detect the trunk branch (`develop`, `main`, `master` in that order) and its merge point with the current branch:

```bash
git merge-base HEAD <trunk>
```

Use that sha as the base. All commits in `git log --oneline <base>..HEAD` are the ones this branch adds.

### Step 2 — Count and list the commits

```bash
git log --oneline <base>..HEAD
```

If there are 0 or 1 commits, report that there is nothing to tidy and stop.

### Step 3 — Check the pushed state

```bash
git branch -vv
git log --oneline origin/<branch>..HEAD
```

- No upstream or no pushed commits → safe, local-only rewrite.
- Pushed commits exist in the range → say so plainly: tidying will require `git push --force-with-lease` afterwards, and ask whether to continue. A no stops everything.

### Step 4 — Propose the tidy plan

Present to the user:

- The commit list as it stands.
- The default plan: squash **all** of them into one commit.
- The proposed new message: a Conventional Commits message synthesized from the commit subjects and the overall diff (`<type>(<scope>): <summary>` plus a body listing the main changes; type and scope from what the changes actually are).

Ask to confirm the plan, or accept a cutoff instead (tidy only the newest N commits: the base becomes `HEAD~N`). Adjust the message if the user provides one.

### Step 5 — Backup

Offer a backup branch so nothing is lost:

```bash
git branch tidy-backup/<branch>-<short-date> HEAD
```

Create it unless the user declines. Mention it can be deleted later with `git branch -D`.

### Step 6 — Squash

```bash
git reset --soft <base>       # or HEAD~N per the confirmed plan
git commit -m "<confirmed message>"
```

`--soft` keeps every change staged; nothing in the working tree is lost.

### Step 7 — Report

Show the before/after:

```bash
git log --oneline -1
git status --short
```

Report the backup branch name and, if the branch was pushed before, remind the user that publishing the tidied history needs `git push --force-with-lease origin <branch>` — run it only if they ask.

## Notes

- Squash-by-topic (grouping commits into several conventional commits instead of one) is out of scope for this skill; for multi-logical changes, split them with the git-commit skill first and tidy afterwards if still wanted.
- A hot-reload or session restart between the reset and the commit leaves the branch mid-tidy with everything staged: the commit in step 6 is safe to re-run at any time, and `git branch tidy-backup/… <base>` plus `git reset --hard <backup>` restores the old shape if the user asks.
