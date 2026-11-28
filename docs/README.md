# 项目文档

- [产品设计](../DESIGN.md)：问题、目标体验、边界与成功标准。

插件声明 `inject = ['agents', 'workspaceRegistry']`，在 `apply` 启动时扫描 `agents.list()` 中的现有 Agent，
并在 `agent/created` 收到未取消的 `startup` 或 `resume` 事件时做资格校验，不立即写置顶状态。
仅当会话不是子代理（`origin !== 'subagent'`）、没有 `parentSession` 且非 `isSeeded`，
同时 `agents.turnBoundaryOf(agent.session)` 满足 `openTurnStartSeq === null && lastTurn === 0`，
且收件箱尚无待执行回合（`inbox.nextTurn` 为空且 `inbox.nextStep` 中无 `user` / `goal` 消息）时，
才加入 `WeakSet` 待触发集合。
`clear` 与 `compact` 来源以及已有对话轮次的恢复会话均不获得资格。

宿主提交收件箱变更后发出 `agent/inbox/inserted`。
若会话仍处于空白状态且消息来源为 `user` 或 `goal`，插件在异步调用原生 `workspaceRegistry.pinSession` 前先消耗资格，
避免后续发送覆盖手动取消置顶；若非用户来源消息进入 `nextTurn`（例如定时任务唤醒）或会话已进入回合，
则回收资格，防止后续人工插话误置顶，而空白期内的 `nextStep` 上下文注入（如 `runtime-context`）保留资格。
Agent 退出时清除尚未使用的资格；置顶写入不阻塞发送，失败仅记录日志。

## 验证

运行 `npm test`、`npm run check`、`npm pack --dry-run --json` 与工作区脚手架检查。
7 条单元测试直接加载构建产物 `index.js`，覆盖空会话不置顶、重启恢复空白会话、
插件启停/重载时已存活会话、`/goal`（含无附件与带附件）首轮置顶、定时任务与非用户唤醒收回资格、
忽略 `clear`/`compact`/分叉/子代理/取消/已销毁会话以及失败隔离。
在 DSH `0.2.2-rc.5` 隔离的真实 Host 运行时（挂载 `dsh-agent-loop`、`dsh-session-persistence-jsonl` 与 `dsh-workspace`，
拦截 `agent/pre-step` 以免调用真实模型）中，实测验证了插件加载前已存在的空白会话首次发送置顶、
空白会话落盘后 `resume` 首次发送置顶、取消置顶后再 `resume` 不重复置顶、`/goal` 首轮置顶、
定时任务运行后人工追问不置顶、子代理不置顶，以及停用插件后既有置顶保留且新会话不再置顶。
该测试未驱动浏览器 UI 图钉交互；升级 DSH 后，还应在一次性 Web profile 中核对重开会话和 Atlas 内的独立开关。

[英文用法](../README.md) · [中文用法](../README.zh.md) · [开发约定](../AGENTS.local.md)
