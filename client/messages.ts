import { defineTranslations } from "@getpaseo/plugin/client";
import type { Role } from "../shared/children";
import type { Strategy } from "../shared/pilot";

const en = {
  trigger: "Strategy",
  pillTitle: "Strategy: {{value}}",
  strategy: {
    off: "Off",
    smart: "Smart",
    smartRecommended: "Smart (Recommended)",
    ultra: "Ultra",
    persistent: "Persistent",
    orchestrator: "Orchestrator",
    swarm: "Swarm",
    orchestratorSwarm: "Orchestrator + Swarm",
    boost: "Boost",
  },
  row: {
    strategy: "Collaboration strategy",
    defaultModel: "Default child model",
    defaultEffort: "Default thinking",
    roles: "Role assignments",
    model: "Model",
    effort: "Thinking",
    resetRoles: "Reset role overrides",
    a11y: "{{label}}: {{value}}",
  },
  page: {
    backToRoles: "Back to role assignments",
    backToHome: "Back to Swarm Pilot",
    roleModel: "{{role}} · Model",
    roleEffort: "{{role}} · Thinking",
  },
  role: {
    executorLabel: "Executor",
    executorHint: "Implementation, code edits, and tests",
    reviewerLabel: "Reviewer / Auditor",
    reviewerHint: "Code review, verification, and empirical audit",
    researcherLabel: "Researcher",
    researcherHint: "Read-only search, exploration, and analysis",
  },
  summary: {
    followMain: "Follow main agent",
    followMainWith: "Follow main agent · {{label}}",
    followMainUnavailable: "Follow main agent (unavailable)",
    followDefaultModel: "Follow default child",
    followDefaultModelWith: "Follow default child · {{label}}",
    followDefault: "Follow default",
    followDefaultWith: "Follow default · {{label}}",
    followDefaultUnsupported: "Follow default ({{effort}} unsupported)",
    autoEffort: "Auto (per task)",
    invalidConfig: "Invalid (unavailable)",
    unavailableValue: "{{value}} (unavailable)",
    rolesUnavailable_one: "{{count}} role unavailable",
    rolesUnavailable_other: "{{count}} roles unavailable",
    rolesCustomized_one: "{{count}} role customized",
    rolesCustomized_other: "{{count}} roles customized",
  },
  picker: {
    warnEffortReset: "Does not support {{effort}}; thinking resets to auto",
    warnModelUnsupportedEffort: "Selected model does not support {{effort}}",
    warnMainModelUnknown: "Cannot verify the main agent model right now; pick a model manually.",
    warnDefaultModelUnavailable: "Default child model is unavailable; pick a model for this role.",
    catalogFailed: "Failed to load model catalog. Tap to retry.",
    catalogLoading: "Loading...",
    noEffortOptions: "No thinking options available; auto uses the model default.",
    noMatchingModels: "No matching models found.",
    searchPlaceholder: "Search model name or ID",
    searchA11y: "Search models",
  },
  error: {
    saveFailed: "Failed to save setting",
    unavailable: "Option is no longer available. Please choose again.",
    unsupportedDefaultEffort: "Selected model does not support the default thinking level. Choose another level or Auto.",
  },
} as const;

const zhCN = {
  trigger: "协作策略",
  pillTitle: "协作策略：{{value}}",
  strategy: {
    off: "关闭",
    smart: "智能",
    smartRecommended: "智能（推荐）",
    ultra: "Ultra",
    persistent: "Persistent",
    orchestrator: "Orchestrator",
    swarm: "Swarm",
    orchestratorSwarm: "Orchestrator + Swarm",
    boost: "Boost",
  },
  row: {
    strategy: "协作策略",
    defaultModel: "默认子代理模型",
    defaultEffort: "默认思考强度",
    roles: "按角色分配",
    model: "模型",
    effort: "思考强度",
    resetRoles: "恢复角色默认",
    a11y: "{{label}}：{{value}}",
  },
  page: {
    backToRoles: "返回按角色分配",
    backToHome: "返回 Swarm Pilot",
    roleModel: "{{role}} · 模型",
    roleEffort: "{{role}} · 思考强度",
  },
  role: {
    executorLabel: "执行",
    executorHint: "实现、改代码与跑测试",
    reviewerLabel: "审查 / 审计",
    reviewerHint: "代码审查、独立复验与实证质疑",
    researcherLabel: "调研",
    researcherHint: "只读检索、代码探索与信息收集",
  },
  summary: {
    followMain: "跟随主代理",
    followMainWith: "跟随主代理 · {{label}}",
    followMainUnavailable: "跟随主代理（不可用）",
    followDefaultModel: "跟随默认子代理",
    followDefaultModelWith: "跟随默认子代理 · {{label}}",
    followDefault: "跟随默认",
    followDefaultWith: "跟随默认 · {{label}}",
    followDefaultUnsupported: "跟随默认（不支持 {{effort}}）",
    autoEffort: "自动（按任务）",
    invalidConfig: "配置无效（不可用）",
    unavailableValue: "{{value}}（不可用）",
    rolesUnavailable_other: "{{count}} 个角色不可用",
    rolesCustomized_other: "已自定义 {{count}} 个角色",
  },
  picker: {
    warnEffortReset: "不支持 {{effort}}，选择后强度改为自动",
    warnModelUnsupportedEffort: "当前模型不支持 {{effort}}",
    warnMainModelUnknown: "暂时无法确认主代理模型，可手选模型。",
    warnDefaultModelUnavailable: "默认子代理模型不可用，可单独指定此角色模型。",
    catalogFailed: "无法加载目录，点此重试",
    catalogLoading: "正在加载…",
    noEffortOptions: "没有可选档位，自动时使用模型默认值。",
    noMatchingModels: "未找到匹配的模型。",
    searchPlaceholder: "搜索模型名称或 ID",
    searchA11y: "搜索模型",
  },
  error: {
    saveFailed: "未能保存设置",
    unavailable: "选项已不可用，请重新选择。",
    unsupportedDefaultEffort: "当前模型不支持默认思考强度，请选择其他档位或自动。",
  },
} as const;

export const messages = defineTranslations({ resources: { en, "zh-CN": zhCN } });

export const strategyKey: Record<Strategy, keyof typeof en.strategy> = {
  off: "off",
  smart: "smart",
  ultra: "ultra",
  persistent: "persistent",
  orchestrator: "orchestrator",
  swarm: "swarm",
  "orchestrator+swarm": "orchestratorSwarm",
  boost: "boost",
};

export const roleLabelKey: Record<Role, "role.executorLabel" | "role.reviewerLabel" | "role.researcherLabel"> = {
  executor: "role.executorLabel",
  reviewer: "role.reviewerLabel",
  researcher: "role.researcherLabel",
};

export const roleHintKey: Record<Role, "role.executorHint" | "role.reviewerHint" | "role.researcherHint"> = {
  executor: "role.executorHint",
  reviewer: "role.reviewerHint",
  researcher: "role.researcherHint",
};
