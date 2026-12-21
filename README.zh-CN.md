# Swarm Pilot

[English](./README.md) | 简体中文 · [插件概览](./OVERVIEW.zh-CN.md)

一个 [Paseo](https://paseo.sh) 插件，在 Paseo 原生多代理编排之上提供协作策略选择器、本机全局默认配置，以及可选的按角色子代理模型与思考强度偏好。

![Swarm Pilot 面板](./assets/panel-zh-CN.png)

![按角色分配](./assets/roles-zh-CN.png)

## 安装

从 npm 安装：

```bash
paseo plugin add npm:@kafuuchino-s/paseo-swarm-pilot
```

从 GitHub 安装：

```bash
paseo plugin add git:kafuuchino-s/paseo-swarm-pilot
```

更新到最新版本：

```bash
paseo plugin update swarm-pilot
```

## 功能特性

- **统一入口**：在新会话、新工作区与顶层交互会话的输入栏中提供唯一入口（自动对子代理与后台会话隐藏）。
- **8 种协作策略**：`关闭`、`智能（推荐）`、`Ultra`、`Persistent`、`Orchestrator`、`Swarm`、`Orchestrator + Swarm` 与 `Boost`（DeepCoder 与 DeepInvestigator）。
- **本机全局默认 + 单会话覆盖**：在 **Settings → Plugins → Swarm Pilot** 中一次配好默认策略、默认子代理模型/思考强度与按角色默认分配（`executor`、`reviewer`、`researcher`），所有新对话自动继承；单个对话仍可在输入栏面板中临时覆盖并实时校验本机提供方目录。
- **原生多语言界面**：自动跟随 Paseo 的 **Settings → Language**（支持英文与简体中文）。
- **零运行时依赖**：纯 TypeScript，不启动子进程、不发起外部网络请求、不读取凭据或工作区文件。

## 本地开发

```bash
npm install
npm run typecheck
npm test
npm pack --dry-run --ignore-scripts
```

本地 daemon 调试：

```bash
paseo plugin install /absolute/path/to/swarm-pilot
paseo plugin reload swarm-pilot
paseo plugin ls swarm-pilot
```

## 许可证

MIT — 详见 [LICENSE](./LICENSE)。
