import {
  useAgent, useComposer, useComposers, useSettings, useTranslation, type PluginClientContext,
  type PluginComposerItemProps, type PluginComposerPillItemProps, type PluginComposerPillPopoverProps,
} from "@getpaseo/plugin/client";
import { Action, ComposerPill, Modal } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { key, selection } from "./shared/pilot";
import { defaultsSettings, emptyDefaults } from "./shared/settings";
import { messages, strategyKey } from "./client/messages";
import { PilotPanel } from "./client/panel";
import { PilotSettings } from "./client/settings";

function useHostDefaults() {
  const settings = useSettings(defaultsSettings);
  return settings.status === "ready" ? settings.values : emptyDefaults;
}

// Draft and New workspace controls only have access to their own composer, not a pill anchor.
function DraftStrategy({ theme }: PluginComposerItemProps) {
  const composer = useComposer();
  const defaults = useHostDefaults();
  const { t } = useTranslation(messages);
  const [open, setOpen] = useState(false);
  if (composer.context === "agent") return null;
  const value = selection(composer.agent.metadata[key], defaults.strategy);
  const label = value === "off" ? t("trigger") : t(`strategy.${strategyKey[value]}`);
  return <>
    <Action title={label} icon="Workflow" onPress={() => setOpen(true)} />
    <Modal title="Swarm Pilot" open={open} onOpenChange={setOpen}>
      <PilotPanel composer={composer} defaults={defaults} theme={theme} open={open} />
    </Modal>
  </>;
}

// Only the pill has the agent ID needed to exclude child sessions.
function useStrategy(id: string) {
  const defaults = useHostDefaults();
  return useAgent(id, a => !a.provider || a.parentAgentId || a.parentAgent || a.background
    ? null : selection(a.metadata[key], defaults.strategy));
}

function StrategyPill({ agentId, openPopover }: PluginComposerPillItemProps) {
  const value = useStrategy(agentId);
  const { t } = useTranslation(messages);
  if (!value) return null;
  const label = t(`strategy.${strategyKey[value]}`);
  return <ComposerPill icon="Workflow" label={value === "off" ? t("trigger") : label}
    title={t("pillTitle", { value: label })}
    onPress={() => openPopover(props => <StrategyMenu {...props} agentId={agentId} />)} />;
}

function StrategyMenu({ agentId, theme, layout }: PluginComposerPillPopoverProps) {
  const current = useStrategy(agentId);
  const defaults = useHostDefaults();
  const [composer] = useComposers({ agentId });
  if (!current || !composer) return null;
  return <PilotPanel composer={composer} defaults={defaults} theme={theme} showTitle={!layout.compact} />;
}

export default function contribute(client: PluginClientContext) {
  const draft = client.addComposerItem({ id: "pilot-mode", Component: DraftStrategy });
  const pill = client.addComposerPillItem({ id: "pilot", title: "Swarm Pilot", Component: StrategyPill });
  const settings = client.addSettingsScreen({
    id: "defaults",
    title: messages.message("settings.title"),
    icon: "Workflow",
    Component: PilotSettings,
  });
  return () => { settings(); pill(); draft(); };
}
