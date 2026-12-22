# git-suite

Conventional git skills for Claude Code: **commit**, **branch**, **pr**, **tidy**. Installed as plugin skills, each is also available as a slash command (`/git-suite:git-commit`, `/git-suite:git-branch`, `/git-suite:git-pr`, `/git-suite:git-tidy`).

- **git-commit** — examines the diff, reads repository rules (commitlint/CONTRIBUTING), checks merge/conflict states, splits changes into logical commits, writes Conventional Commits messages.
- **git-branch** — validates and creates branches following the Conventional Branch spec (`feature/`, `bugfix/`, `hotfix/`, `release/`, `chore/`).
- **git-pr** — pushes the branch and creates a PR/MR through the hosting platform's API: github, gitlab (including self-hosted CE/EE) and gitea (including Forgejo). No platform CLI needed — API calls go through `curl`.

## Dependencies

| Skill | Needs |
|---|---|
| git-commit, git-branch | git |
| git-pr | git, `curl`, and one environment variable token for the detected platform: `GITHUB_TOKEN` / `GITLAB_TOKEN` / `GITEA_TOKEN` (personal access token with repo/project write scope) |

A missing token stops the flow with setup instructions before anything is created.

## Install

At a Claude Code prompt:

```text
/plugin install git-suite --marketplace dp9u0/claude-code-plugins
```

Or from a shell:

```shell
claude plugin install git-suite --marketplace dp9u0/claude-code-plugins
```

## Skills

| Skill | Slash command | What it does |
|---|---|---|
| git-commit | `/git-suite:git-commit` | Conventional Commits flow with repository rules, conflict states and logical splitting |
| git-branch | `/git-suite:git-branch` | Conventional Branch naming (`feature/` `bugfix/` `hotfix/` `release/` `chore/`) with trunk detection |
| git-pr | `/git-suite:git-pr` | Platform detection, conflict pre-check, push, PR/MR creation (draft supported), template support, URL report |
| git-prune | `/git-suite:git-prune` | Deletes local branches marked `[gone]` (upstream deleted on the remote), with worktree cleanup and unmerged-commit confirmations |
| git-tidy | `/git-suite:git-tidy` | Squashes the current branch's scattered commits into one clean conventional commit (soft reset, backup branch, force-push guard) |
