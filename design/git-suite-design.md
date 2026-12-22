# git-suite 插件设计文档（git-commit + git-branch + git-pr）

> 交付物是设计文档，不含实现代码。实现按本文档执行，验收走"验证方式"一节。

## Context

基于已确认的市场约定（market 名 cc-plugins；新插件放 `plugins/<name>/`；条目 name 与 plugin.json name 完全一致）和现有资产（用户级 git-commit 技能只做 commit 且带安全红线；用户级 conventional-branch 技能管分支命名；官方 commit-commands 插件是轻量 slash 命令），为市场新增一个提供 **git-commit、git-branch、git-pr** 三块能力的插件。git-pr 按托管平台（github / gitlab / gitea）耦合。插件名已确认：**git-suite**。

## 一、能力划分与重叠处理

| 能力 | 边界（做） | 边界（不做） |
|---|---|---|
| `/git-suite:commit` | 仓库规则读取（commitlint/CONTRIBUTING）、merge/conflict 状态检查、逻辑拆提交、Conventional Commits 消息 | 不 push、不建 PR、不改历史 |
| `/git-suite:branch` | conventional-branch 规范校验、trunk 探测、分支创建。前缀只支持五个目的类型：`feature/`（`feat/`）、`bugfix/`（`fix/`）、`hotfix/`、`release/`、`chore/`——不提供 AI 来源前缀（`claude/`、`ai/` 等，已确认去掉） | 不提交、不 push |
| `/git-suite:pr` | 平台检测 → 建分支（复用 branch 规范）→ 单提交 → push → 创建 PR/MR → 输出 URL | 不做多逻辑拆提交（引导去 `/git-suite:commit`） |

**重叠处理**：命名规范与提交工作流两个段落会在三个命令中复用。处理方式：单一事实源放 `references/CONVENTIONS.md`，三个命令文档开头指示模型先读该文件，命令内只写各自增量逻辑——避免三处文本漂移。

**git-commit 复用还是独立实现：独立实现。** 理由：
- 复用用户级技能 = 插件不自包含（换机器装了插件还要另装技能），违背市场分发的基本盘。
- 用户级 git-commit 技能保留不动，作为自然语言触发（"帮我提交"）的入口；插件命令 `/git-suite:commit` 是显式入口，二者并存、触发机制不同（技能按相关性加载，命令按点名执行），行为规则文本对齐搬运不漂移。
- 与官方 commit-commands 的差异定位：**深度档**。官方 `/commit-commands:commit` 是轻量注入式（只灌 status/diff 上下文，无合并状态检查、无仓库规则读取、不拆提交）；git-suite:commit 补齐这三块深度。快糙猛场景继续用官方命令，深度场景用 git-suite。

## 二、git-pr 平台耦合设计

**两层划分**：
- 抽象层 = `pr.md` 命令文档的流程骨架：平台检测 → 分支（复用命名规范）→ 提交（单提交路径）→ push → 创建 PR/MR → 输出 URL。骨架对平台无感知。
- 适配层 = 文档内按平台分节的 API 调用表（token 来源、创建端点、模板路径差异），检测步骤命中平台后进入对应分节。

**不依赖官方 CLI，直连 API**：沙箱自带 `$.http.fetch`（走宿主网络）与 `$.env.get`，创建 PR/MR 对三个平台都只是一个带 token 的 POST 请求，插件进程内完成，零外部 CLI。代价：API 漂移风险由插件承担（本插件只用创建这一个稳定端点，面很小）、认证改为环境变量 token（放弃 glab/tea 的登录流）。

**平台检测协议**：
1. `--platform <name>` 参数显式覆盖（优先级最高）；用户对某主机指定过一次后，主机名 → 平台映射存入 `$.store`，此后自动命中（学习式，免每次带参数）。
2. `$.store` 无映射时：`git remote get-url origin` 解析 hostname——`github.com`（含 SSH 形式）→ github；hostname 含 `gitlab` → gitlab；其余 → gitea。
3. 理由：URL 解析确定性最强、零外部依赖；Gitea/Forgejo 本身即自托管服务，自建站点按 gitea 兜底是最简单的合理假设（pulls 端点同形）。已知限制：私有 GitLab 主机名不含 `gitlab` 时会误入 gitea 桶，靠 `--platform` 一次性纠正（学习式映射记住）；同平台多实例共用一个环境变量 token，跨实例不同 token 留待需要时扩展。

**适配层三平台 API 表**：

| 平台 | token 来源（`$.env.get`） | 创建端点 | 差异点 |
|---|---|---|---|
| github | `GITHUB_TOKEN` | `POST /repos/{owner}/{repo}/pulls` | 术语 PR；模板 `.github/PULL_REQUEST_TEMPLATE.md` |
| gitlab（gitlab.com 及私有部署 CE/EE） | `GITLAB_TOKEN` | 先 `GET {实例域名}/api/v4/projects/{URL 编码的 owner%2Frepo}` 查项目 id，再 `POST …/merge_requests` | 术语 MR；token 头 `PRIVATE-TOKEN`；同平台多实例共用一个 token（已知限制）；模板 `MR_TEMPLATE` 类文件 |
| gitea（含 Forgejo 自托管） | `GITEA_TOKEN` | `POST {实例域名}/api/v1/repos/{owner}/{repo}/pulls` | 术语 PR；token 头 `Authorization: token …`；模板 `PULL_REQUEST_TEMPLATE.md` |

**依赖声明与降级**：依赖从 CLI 变为**环境变量 token**。声明三处——README 依赖表、`pr.md` 开头按平台列出所需 token 变量名、运行时 `$.env.get` 检测。降级行为：token 缺失 → 打印"设置 `XXX_TOKEN`（PAT 需要的权限范围）"指引并停止，不做半截操作（建了分支建不了 PR 比明确失败更糟）。push 本身走 git（无需 token，凭用户既有 git 凭证）。

**平台差异点记录**（适配层内容）：术语 PR/MR；gitlab 的项目 id 二段查询；模板文件位置按上表；检测到模板就用，否则从 diff 生成描述（语言跟随提交语言）。

## 三、结构产出

```text
plugins/git-suite/
├── .claude-plugin/plugin.json
├── README.md                  # 依赖说明（三平台环境变量 token）、安装行、命令速览
├── commands/
│   ├── commit.md              # /git-suite:commit
│   ├── branch.md              # /git-suite:branch
│   └── pr.md                  # /git-suite:pr
└── references/
    └── CONVENTIONS.md         # 命名规范 + 提交规则（单一事实源，三个命令先读它）
```

**plugin.json**：`name: git-suite`、`version: 0.1.0`、`description`、`license: MIT`、`author: dp9u0`。无 userConfig（首版无配置面；`--platform` 走参数）。

**形态选择**：三个能力全部做成 **commands**，不建 skills。理由：三者都是显式意图触发（点名要做 commit/branch/pr），命令提供确定性入口；知识型被动触发已由用户级 conventional-branch 技能覆盖，插件内再建 skill 会造成双入口。

**marketplace.json 条目**：

```json
{ "name": "git-suite", "description": "Conventional git commit, branch and cross-platform PR commands (github/gitlab/gitea)", "source": "./plugins/git-suite" }
```

## 四、反方论证：单插件是错的吗

**拆成三个独立插件的 pros**：独立安装（只要 pr 的人不装 commit）；独立 semver 演进（pr 改动不 bump commit 版本）；职责单一、单仓更小。

**cons**：
1. 共享规范（命名 + 提交规则）要么三处重复（漂移），要么再加一个"规范插件"做依赖——而 plugin.json 的 `dependencies` 机制面向 `$` 类型契约，不适合 markdown 共享。
2. 三份 manifest / README / validate / test 循环，维护成本 ×3。
3. 单人使用场景安装粒度无收益：三件套总是全装。
4. 版本 skew：pr 的行为依赖 commit 的工作流约定，拆开后需人工协调三边版本。

**结论：单插件。** 记录拆分触发条件，命中任一再拆：(a) 平台适配层膨胀到需要独立发版节奏；(b) 出现"只要 commit 不要其他"的真实外部用户；(c) 某能力需要与其他能力不兼容的独立演进。

## 五、决策记录（局部决定 + 理由）

| 决定 | 理由 |
|---|---|
| 平台检测 = remote URL hostname + `--platform` 覆盖 | 确定性、零外部依赖 |
| PR/MR 创建 = 直连 API（`$.http.fetch`），不用 gh/glab/tea | 沙箱自带 http/env，零外部 CLI；只用稳定端点，漂移面小 |
| token = 环境变量（`GITHUB_TOKEN`/`GITLAB_TOKEN`/`GITEA_TOKEN`），缺失 = 停止 + 设置指引 | 半截操作比明确失败更糟；env 比登录流简单 |
| pr 内提交 = 单提交，多逻辑引导去 `/git-suite:commit` | 保持 pr 流程线性 |
| MR 模板存在则用，否则从 diff 生成 | 模板是仓库内文件，`$.fs.read` 直读，最简 |
| 全 commands、无 skills | 显式意图触发；知识型入口已由用户级技能覆盖 |
| 版本 0.1.0 起步，遵循 CLAUDE.md 语义化版本规则 | 仓库既有约定 |

## 验证方式

- 设计阶段：本文档评审确认（已完成）。
- 实现阶段：`claude plugin validate plugins/git-suite` → 真机验证——github 全流程（branch → commit → pr，仓库即 github）至少跑通一遍；gitlab/gitea 按各自 token 可用性各跑建 MR/PR 冒烟；token 缺失降级路径手动验证（临时清空对应环境变量）。
- 仓库级：marketplace.json 条目 name 一致性检查（安装一次验证 Plugin not found 不出现）。
