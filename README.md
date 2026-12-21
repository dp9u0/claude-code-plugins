# claude-code-plugins

Claude Code 插件市场（plugin marketplace），存放自研插件。

## 安装

```bash
claude plugin marketplace add dp9u0/claude-code-plugins
claude plugin install <plugin-name>@guodp-marketplace
```

## 结构

```md
claude-code-modes/
├── .claude-plugin/
│   └── marketplace.json   # 市场清单
└── plugins/               # 每个插件一个子目录，内含 .claude-plugin/plugin.json
```

## 开发

插件放 `plugins/<name>/`，在 `.claude-plugin/marketplace.json` 的 `plugins` 数组里加对应条目（`name` 与插件 `plugin.json` 的 `name` 保持一致），然后本地校验：

```bash
claude plugin validate .
```

本地测试时直接把本目录 add 为 marketplace，插件改动在 `/reload-plugins` 后生效。
