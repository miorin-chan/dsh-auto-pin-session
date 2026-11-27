# 项目文档

- [产品设计](../DESIGN.md)：问题、目标体验、边界与成功标准。

插件在 `agent/created` 时只标记符合条件的 `startup` Agent，不写置顶状态。
恢复、清空和压缩会话不会重新获得资格。
有父会话、带初始种子、由子代理拥有或已取消的启动也不参与。

宿主提交收件箱变更后发出 `agent/inbox/inserted`。
插件只在收到第一条 `source.kind === 'user'` 的消息时消耗资格，并调用原生 `workspaceRegistry.pinSession` 持久化置顶状态。
后续消息不会覆盖手动取消置顶。Agent 退出时清除尚未使用的资格。
置顶写入不阻塞发送，失败仅记录日志。

## 验证

运行 `pnpm install --frozen-lockfile`、`npm test`、`npm run check` 和 `npm pack --dry-run --json`。
测试直接加载构建产物，覆盖空会话不置顶、首条用户消息只触发一次、来源筛选和失败隔离。
在 DSH `0.2.2-rc.5` 的隔离 SDK Host 内，用真实发送请求验证了空会话不置顶、首条消息入队即置顶、
手动取消后继续发送不再置顶，以及停用后首条消息也不置顶。
该测试不调用模型，未检查浏览器图钉。
升级 DSH 后，还应在一次性 Web profile 中核对重开会话和 Atlas 内的独立开关。

[英文用法](../README.md) · [中文用法](../README.zh.md) · [开发约定](../AGENTS.local.md)
