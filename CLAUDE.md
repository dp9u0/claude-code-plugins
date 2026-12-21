# claude-code-plugins

插件市场仓库（market 名 guodp-marketplace，清单在 .claude-plugin/marketplace.json）。新插件放 plugins/<name>/，每个插件自带 .claude-plugin/plugin.json；marketplace.json 条目的 name 必须与该插件 plugin.json 的 name 完全一致，否则安装时报 Plugin not found。marketplace.json 的条目 source 用相对路径，安装后插件从仓库目录实时读取，改代码只需 /reload-plugins。

## 版本号规则

每个插件有独立版本号（各自 plugin.json 的 version）。插件有改动、准备提交时，按修改范围先更新版本号再提交：

- 破坏性变更（标记改名或删除、配置项删除、改写结果语义不兼容）：0.x 阶段升 minor（如 0.2.0 → 0.3.0）并在提交信息写 BREAKING CHANGE；到 1.0.0 之后升 major。
- 新功能（新增标记、新增注入能力、新增配置项）：升 minor。
- 缺陷修复、提示词措辞调整等不改变对外行为语义的改动：升 patch。

提交前顺序：`claude plugin validate plugins/<name>` 通过 → `claude plugin test plugins/<name>` 通过 → 更新版本号 → 提交。插件 README 描述与行为不一致时一并更新。
