# Autopin

[简体中文](README.zh.md)

A new session is pinned in the sidebar when you send its first message.
Empty sessions stay unpinned. If you unpin a session, sending more messages or reopening it will not pin it again.
Forks and subagent sessions are skipped.
Disabling the plugin keeps existing pins.

Run `pnpm install` in this checkout, select it in **Plugins → Add plugin**, and enable **Autopin**.

Requires DeepSeek Harness with the workspace registry.

[Project documentation](docs/README.md)

## Screenshots

After the first message is sent, the new session has a pin in the sidebar.
The screenshots show the Chinese interface.

**Pinned session**

<picture> <source media="(prefers-color-scheme: dark)" srcset="docs/assets/screenshots/main-dark.png"> <img width="221"
alt="Sidebar pin on a new session after its first message" src="docs/assets/screenshots/main-light.png"> </picture>

