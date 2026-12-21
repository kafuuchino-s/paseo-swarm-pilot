# Swarm Pilot

English | [简体中文](./README.zh-CN.md) · [Plugin Overview](./OVERVIEW.md)

A [Paseo](https://paseo.sh) plugin that adds a collaboration strategy selector and optional per-role child model preferences on top of Paseo's native multi-agent orchestration.

![Swarm Pilot panel](./assets/panel-en.png)

![Role assignments](./assets/roles-en.png)

## Install

From the Paseo Plugin Registry (after approval):

```bash
paseo plugin add kafuuchino-s/swarm-pilot
```

From npm:

```bash
paseo plugin add npm:@kafuuchino-s/paseo-swarm-pilot
```

From GitHub:

```bash
paseo plugin add git:kafuuchino-s/paseo-swarm-pilot
```

## Features

- **Single unified entry point** across draft composers, the New workspace screen, and active top-level interactive sessions (automatically hidden on child and background sessions).
- **8 collaboration modes**: `Off`, `Smart (Recommended)`, `Ultra`, `Persistent`, `Orchestrator`, `Swarm`, `Orchestrator + Swarm`, and `Boost` (DeepCoder & DeepInvestigator).
- **Host defaults + per-conversation overrides**: configure global default strategy, child model/thinking, and per-role overrides (`executor`, `reviewer`, `researcher`) once in **Settings → Plugins → Swarm Pilot**, with instant per-conversation overrides validated against Paseo's live provider catalog.
- **Native runtime localization**: automatically follows Paseo **Settings → Language** (`en` and `zh-CN`).
- **Zero runtime dependencies**: pure TypeScript, no subprocesses, no external network calls, no filesystem or credential access.

## Development

```bash
npm install
npm run typecheck
npm test
npm pack --dry-run --ignore-scripts
```

For local daemon testing:

```bash
paseo plugin install /absolute/path/to/swarm-pilot
paseo plugin reload swarm-pilot
paseo plugin ls swarm-pilot
```

## License

MIT — see [LICENSE](./LICENSE).
