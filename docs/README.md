# 项目文档

插件在 Host 监听 `agent/created`。`startup` 代表新建 Agent，恢复会话用 `resume`。
监听器另外排除有父会话、带初始种子、由子代理拥有或已取消的启动。
事件触发时会话已注册，插件调用原生 `workspaceRegistry.pinSession`，由宿主持久化置顶状态并更新侧栏。
置顶失败仅写入日志，新会话仍可正常启动。

## 验证

运行 `pnpm install --frozen-lockfile`、`npm test`、`npm run check` 和 `npm pack --dry-run --json`。
测试直接加载构建产物，覆盖启动来源筛选、等待原生写入和失败隔离。
升级 DSH 后在一次性 profile 中验证连续新建两条会话、取消置顶后重开，以及单独关闭 Atlas 内的插件开关。

[英文用法](../README.md) · [中文用法](../README.zh.md) · [开发约定](../AGENTS.local.md)
