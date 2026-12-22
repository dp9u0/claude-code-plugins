---
name: git-pr
description: 'Use this skill when the user wants to push a branch and create a pull request or merge request, including phrases like "提个 PR", "建个 MR", "提交并创建 PR" or "先提个草稿 PR". Detects the hosting platform from the remote URL (github, gitlab, gitea including self-hosted and Forgejo), pre-checks merge conflicts, and creates the PR/MR through its API with curl (draft PRs supported). Pushes the branch to origin as part of the flow.'
license: MIT
allowed-tools: shell(git:*), shell(curl:*), shell(test:*)
---

# Cross-platform PR/MR

Push the working branch to origin and create a PR/MR on the hosting platform. Works with github, gitlab (gitlab.com and self-hosted CE/EE) and gitea (including Forgejo) — no platform CLI required, everything goes through the platform API with `curl`.

Draft PRs are supported: when the user asks for a draft / wip PR (or passes `--draft`), the PR/MR is marked as a draft on every platform.

## Workflow

**Follow these steps in order. Never skip the token or conflict checks.**

### Step 1 — Detect the platform

```bash
git remote get-url origin
```

Parse the hostname from the URL (both `https://host/owner/repo` and `git@host:owner/repo` forms):

- Host is `github.com` → **github**; token variable `GITHUB_TOKEN`
- Hostname contains `gitlab` → **gitlab**; token variable `GITLAB_TOKEN`
- Anything else (self-hosted gitea/forgejo and unknown hosts) → **gitea**; token variable `GITEA_TOKEN`

The user may pass `--platform github|gitlab|gitea` as an explicit override — it wins over URL parsing. This matters for self-hosted instances whose hostname does not match: a private gitlab at `git.corp.example.com` needs `--platform gitlab` on first use.

### Step 2 — Check the token

```bash
test -n "$GITHUB_TOKEN"   # or GITLAB_TOKEN / GITEA_TOKEN per the detected platform
```

If the token variable is empty or unset, stop here and tell the user to set it (a personal access token with repo/project write scope), for example `export GITHUB_TOKEN=ghp_…`. Do not run any further steps — creating the branch but not the PR is worse than a clean stop.

### Step 3 — Prepare the branch

Read the current branch with `git branch --show-current`.

- If on a trunk branch (`main`, `master`, `develop`): create a working branch first, following the Conventional Branch naming rules — `<type>/<description>`, lowercase, kebab-case, types `feature/`（`feat/`）、`bugfix/`（`fix/`）、`hotfix/`、`release/`、`chore/`; no underscores, spaces, or consecutive hyphens. Detect the base branch before creating.
- If already on a working branch: keep it.

Then stage and commit pending changes as a single commit following the Conventional Commits message format (`<type>(<scope>): <summary>` imperative summary ≤72 chars). If the changes contain more than one logical change, stop and tell the user to split them first (make the commits), then re-run this skill — this flow is linear by design.

### Step 4 — Conflict pre-check (before pushing anything)

```bash
git fetch origin <base-branch>
git merge-tree --write-tree origin/<base-branch> HEAD
```

- Exit code 0: the branch merges into the base cleanly — continue.
- Exit code 1: conflicts. Print the conflicted file list from the output, tell the user to merge or rebase the base branch into the working branch and resolve, and stop. Do not push and do not create the PR.
- The command itself fails (git older than 2.38): skip this check with a one-line note and continue — the platform will surface conflicts after creation.

Draft PR exception: when the user explicitly asked for a draft/wip PR, a conflicted state does not stop the flow — report the conflicts and continue to create the PR as a draft (the point of a draft is early visibility). Regular PRs always stop.

### Step 5 — Push

```bash
git push -u origin <branch-name>
```

If the push fails, stop and report the error. Do not force push, ever.

### Step 6 — Build the title and description

- Title: from the commit message summary. Draft mode prefixes it per platform (see the adapter table).
- Body: from the commit body, plus a short summary of the diff.
- PR/MR template: if the repository has one, use it as the body skeleton and fill the sections. Known locations — github: `.github/PULL_REQUEST_TEMPLATE.md`, `docs/PULL_REQUEST_TEMPLATE.md`, `PULL_REQUEST_TEMPLATE.md`; gitlab: `.gitlab/merge_request_templates/`; gitea: `PULL_REQUEST_TEMPLATE.md`. If no template exists, generate the description from the diff. Write it in the same language as the commit message.

### Step 7 — Create the PR/MR (platform adapter)

**github** (`https://api.github.com`, `Authorization: Bearer $GITHUB_TOKEN`):

```bash
curl -s -X POST \
  -H "Authorization: Bearer $GITHUB_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/<owner>/<repo>/pulls \
  -d '{"title":"<title>","head":"<branch-name>","base":"<base-branch>","body":"<body>","draft":<true|false>}'
```

**gitlab** (`https://<gitlab-host>`, `PRIVATE-TOKEN: $GITLAB_TOKEN`) — two calls, the project id comes first:

```bash
curl -s -H "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "https://<gitlab-host>/api/v4/projects/<url-encoded owner%2Frepo>"
# then, with the numeric id from the response:
curl -s -X POST \
  -H "PRIVATE-TOKEN: $GITLAB_TOKEN" \
  "https://<gitlab-host>/api/v4/projects/<project-id>/merge_requests" \
  -d "source_branch=<branch-name>&target_branch=<base-branch>&title=<title>&description=<body>&draft=<true|false>"
```

On gitlab instances older than 14.x where `draft` is not accepted, prefix the title with `Draft: ` instead.

**gitea** (`https://<gitea-host>`, `Authorization: token $GITEA_TOKEN`) — no native draft field; draft is expressed as a `WIP: ` title prefix, which blocks merging until the prefix is removed:

```bash
curl -s -X POST \
  -H "Authorization: token $GITEA_TOKEN" \
  "https://<gitea-host>/api/v1/repos/<owner>/<repo>/pulls" \
  -d '{"title":"<WIP: title>","head":"<branch-name>","base":"<base-branch>","body":"<body>"}'
```

### Step 8 — Report

From the API response, report to the user:

- The PR/MR web URL (`html_url` on github/gitea, `web_url` on gitlab)
- The number or iid, and whether it was created as a draft
- Source branch → target branch

If the API answers with an error (401/403/422), print the message field verbatim, explain the likely cause (expired token, wrong scope, duplicate PR), and stop. Do not retry automatically.

## Notes

- `curl` is the only network tool: tokens stay in the environment and are never printed. When a command would echo the token, quote the header so the shell expands it without listing it.
- API drift is bounded: this skill only uses the PR-creation endpoints, which are stable across github, gitlab and gitea/forgejo.
- json bodies with CJK content: pass `-d` payloads through a temporary file (`curl -d @file`) to avoid shell quoting errors, and delete the file afterwards.
