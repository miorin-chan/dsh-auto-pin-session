# 项目文档

- [产品设计](../DESIGN.md)：问题、目标体验、边界与成功标准。

插件声明 `inject = ['agents', 'sessions', 'workspaceRegistry']`，
在 `apply` 启动时分别扫描 `agents.list()` 中的现有 Agent 与 `sessions.list()` 中未被 Agent 接管的现有原生 `Session`，
并在 `agent/created`（未取消的 `startup` 或 `resume`）及全局 `session/created` 事件时做资格校验，不立即写置顶状态。
仅当会话不是子代理或侧边会话（`origin !== 'subagent' && origin !== 'side'`）、没有 `parentSession` 且非 `isSeeded`，
同时 `agents.turnBoundaryOf(session)` 满足 `openTurnStartSeq === null && lastTurn === 0`（对 Agent 还要求
`inbox.nextTurn` 为空且 `inbox.nextStep` 中无 `user` / `goal` 消息）时，才加入对应的 `WeakSet` 待触发集合。
`clear` 与 `compact` 来源以及已有对话轮次的恢复会话均不获得资格；任何 `agent/created` 事件都会先移出无 `Agent` 集合，
交由 Agent 规则统一接管。

宿主提交收件箱变更后发出 `agent/inbox/inserted`；
无宿主 `Agent` 的原生 `Session` 则通过带 `{ global: true }` 的 `session/event` 观察首轮事件。
若会话仍处于空白状态且消息来源为 `user` 或 `goal`（且不带 `acpWake` 自治唤醒标记），
插件在异步调用原生 `workspaceRegistry.pinSession` 前先消耗资格，避免后续发送覆盖手动取消置顶；
若非用户来源消息或自治唤醒进入首轮（或原生 `Session` 在用户消息前出现 `turn/start` 轮次非 `1`、`assistant/message`、
`turn/end`），则回收资格，防止后续人工插话误置顶，而空白期内的 `nextStep` 上下文注入（如 `runtime-context`）保留资格。
Agent 或 `Session` 退出时清除尚未使用的资格；置顶写入不阻塞发送，失败仅记录日志。

## 验证

运行 `npm test`、`npm run check`、`npm pack --dry-run --json` 与工作区脚手架检查。
9 条单元测试直接加载构建产物 `index.js`，覆盖空会话不置顶、重启恢复空白会话、插件启停/重载时已存活会话、
`/goal`（含无附件与带附件）首轮置顶、无宿主 `Agent` 原生 `Session`（如交互式 ACP）首轮人工消息置顶、
定时任务/自治唤醒与非用户唤醒收回资格、忽略 `clear`/`compact`/分叉/侧边/子代理/带种子/取消/已销毁会话以及失败隔离。
在 DSH `0.2.2-rc.5` 隔离的真实 Host 运行时（挂载 `dsh-agent-loop`、`dsh-session-persistence-jsonl` 与 `dsh-workspace`，
拦截 `agent/pre-step` 以免调用真实模型）中，实测验证了插件加载前已存在的空白会话首次发送置顶、
空白会话落盘后 `resume` 首次发送置顶、取消置顶后再 `resume` 不重复置顶、`/goal` 首轮置顶、
定时任务运行后人工追问不置顶、子代理不置顶，以及停用插件后既有置顶保留且新会话不再置顶。
该测试未驱动浏览器 UI 图钉交互；升级 DSH 后，还应在一次性 Web profile 中核对重开会话和 Atlas 内的独立开关。

[英文用法](../README.md) · [中文用法](../README.zh.md) · [开发约定](../AGENTS.local.md)
