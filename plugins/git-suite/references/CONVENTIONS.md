# git-suite 约定（维护者单一事实源）

三个技能（git-commit / git-branch / git-pr）的运行时规则已各自内嵌在 SKILL.md 正文中，保证技能自包含、加载即可靠执行。本文件是这些规则的维护者视角汇总：修改任一技能的规则时，必须同步本文件与对应 SKILL.md。

## 提交规则（来源：Conventional Commits 1.0.0）

- 消息格式 `<type>(<scope>): <summary>`；scope/body/footer 可选；首行 ≤72 字符、祈使语气、句尾无句号。
- 类型表：feat / fix / docs / style / refactor / perf / test / build / ci / chore / revert。
- 破坏性变更：`!` 前缀或 `BREAKING CHANGE:` footer。
- 仓库自带规则（commitlint 配置、CONTRIBUTING.md、近期提交风格）优先于本文件。

## 分支命名规则（来源：Conventional Branch）

- 格式 `<type>/<description>`；目的类型五种：`feature/`（`feat/`）、`bugfix/`（`fix/`）、`hotfix/`、`release/`、`chore/`。
- 全小写；仅 `a-z 0-9 - .`；禁止空格、下划线、连续连字符、`-.`/`.-` 相邻、首尾连字符或点。
- trunk（main/master/develop）无前缀，禁止重名创建。
- 不提供 AI 来源前缀（claude/、ai/ 等，已确认去掉）。

## PR/MR 平台表

| 平台 | token 环境变量 | 创建端点 | 差异 |
|---|---|---|---|
| github | GITHUB_TOKEN | POST /repos/{owner}/{repo}/pulls | Bearer 认证；模板 .github/PULL_REQUEST_TEMPLATE.md |
| gitlab | GITLAB_TOKEN | 先查项目 id 再 POST {host}/api/v4/projects/{id}/merge_requests | PRIVATE-TOKEN 头；模板在 .gitlab/merge_request_templates/ |
| gitea | GITEA_TOKEN | POST {host}/api/v1/repos/{owner}/{repo}/pulls | Authorization: token 头；模板 PULL_REQUEST_TEMPLATE.md |
