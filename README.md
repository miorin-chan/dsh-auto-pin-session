# Autopin

[简体中文](README.zh.md)

A new session is pinned in the sidebar when you send its first message.
Empty sessions stay unpinned. If you unpin a session, sending more messages or reopening it will not pin it again.
Forks and subagent sessions are skipped.
Disabling the plugin keeps existing pins.

Enable **Autopin** in **Session Modular Improvement Plan**.
For standalone use, run `pnpm install` in this checkout and select it in **Plugins → Add plugin**.
Do not install both copies.

Requires DeepSeek Harness with the workspace registry (verified API version `0.2.2-rc.5`).

[Project documentation](docs/README.md)

## Screenshots

After the first message is sent, the new session has a pin in the sidebar.
The screenshots show the Chinese interface.

| | Light | Dark |
| --- | --- | --- |
| Pinned session | ![Sidebar pin on a new session after its first message (light theme)](docs/assets/screenshots/main-light.png) | ![Sidebar pin on a new session after its first message (dark theme)](docs/assets/screenshots/main-dark.png) |
