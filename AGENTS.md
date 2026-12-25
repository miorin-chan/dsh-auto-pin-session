# Agent Guidelines

Bundle-specific rules for `@miorin/dsh-auto-pin-session`, supplementing the enclosing workspace `AGENTS.md`,
`AGENTS.local.md`, `plugins/AGENTS.md`, and `.agents/skills/`.

## Documentation and locales

- Read [DESIGN.md](DESIGN.md) before changing product behavior, and index implementation notes
  and verification records in [docs/README.md](docs/README.md).
- Maintain all eight locales (`en`, `zh`, `ja`, `de`, `es`, `fr`, `pt`, `ru`) together across `locale/*.json`.
  The plugin adds no runtime text, so `locale/*.json` holds only Plugin Manager metadata.
- Screenshots are defined in `scripts/shots.mts`; refresh them with `npx @miorin/dsh-plugin-shots --write`.

## Structure and boundaries

- Source lives under `src/` (`host/`); `index.js`, and compiled `scripts/*.mjs` are build outputs ignored by Git.
- This bundle has only a Host half.
  Its test uses a fake `ctx` to check registration, lifecycle filtering, and failure isolation.
