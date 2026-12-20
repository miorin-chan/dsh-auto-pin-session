# 入木三分

[English](README.md)

发出首条消息时，新会话才会自动加入侧栏置顶区。空会话不会自动置顶。
手动取消置顶后，继续发消息或重开会话都不会再次置顶。
分叉和子代理会话不受影响。关闭插件后，已有置顶仍保留。

在 **会话模块化改良计划** 中开启 **入木三分**。
如需单独安装，在本目录运行 `pnpm install` 后，从 **插件 → 添加插件** 选择本目录。
独立版和聚合版无需同时安装。

需要提供工作区注册服务的 DeepSeek Harness，已核对 `0.2.2-rc.5` 的接口。

[项目文档](docs/README.md)

## 界面截图

发出首条消息后，新会话在侧栏显示置顶标记。

**自动置顶的会话**

<picture> <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/main-dark.png"> <img
width="221" alt="发出首条消息后在侧栏自动置顶的新会话" src="docs/assets/screenshots/main-light.png"> </picture>

