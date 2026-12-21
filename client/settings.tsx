import {
  usePaseo, useSettings, useTranslation, type PluginSurfaceProps,
} from "@getpaseo/plugin/client";
import {
  Icon, Modal, SettingsAction, SettingsCard, SettingsRow, SettingsSection, SettingsSelect, useToast,
} from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  autoEffort, catalog, effectiveModelId, hasInvalidValue, patchSlot, pinnedValue, roles, shortId, SlotPatchError,
  type FieldKind, type Metadata, type Model, type Role, type Slot,
} from "../shared/children";
import type { Strategy } from "../shared/pilot";
import {
  applyDefaultsPatch, defaultsSettings, defaultsToMetadata, hasConfiguredDefaults, isSlotUnboundInSettings,
  type Defaults,
} from "../shared/settings";
import { ChildMenu } from "./child-menu";
import { messages, roleHintKey, roleLabelKey, strategyKey } from "./messages";

const strategies: Strategy[] = ["off", "smart", "ultra", "persistent", "orchestrator", "swarm", "orchestrator+swarm", "boost"];

type Picker = { slot: Slot; field: FieldKind } | null;
type Summary = { text: string; warn?: boolean };

export function PilotSettings({ theme }: PluginSurfaceProps) {
  const settings = useSettings(defaultsSettings);
  const { providers } = usePaseo();
  const { t } = useTranslation(messages);
  const toast = useToast();
  const [models, setModels] = useState<Model[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [picker, setPicker] = useState<Picker>(null);
  const lock = useRef(false);
  const { foregroundMuted, surface2, statusWarning, statusDanger } = theme.colors;
  const size = theme.fontSize?.base ?? 14;
  const small = theme.fontSize?.sm ?? 12;

  useEffect(() => {
    let active = true;
    setFailed(false);
    providers.snapshot().then(snapshot => {
      if (active) setModels(catalog(snapshot.entries));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [providers, attempt]);

  const busy = settings.saving;

  async function handleReset() {
    if (lock.current || busy) return;
    lock.current = true;
    try {
      const ok = await settings.reset();
      if (ok) {
        setPicker(null);
        toast.show(t("settings.resetDone"));
      }
    } finally {
      lock.current = false;
    }
  }

  if (settings.status === "loading") {
    return <View style={{ padding: 16 }}>
      <Text style={{ color: foregroundMuted, fontSize: size }}>{t("settings.loading")}</Text>
    </View>;
  }

  if (settings.status === "error") {
    return <SettingsSection title={t("settings.strategySection")}>
      <SettingsCard>
        <SettingsAction
          label={t("settings.loadFailed")}
          error={settings.error}
          actionLabel={t("settings.retry")}
          disabled={busy}
          onPress={() => void settings.reload()}
        />
      </SettingsCard>
    </SettingsSection>;
  }

  if (settings.status === "invalid") {
    return <SettingsSection title={t("settings.strategySection")}>
      <SettingsCard>
        <SettingsAction
          label={t("settings.invalid")}
          error={settings.error}
          actionLabel={t("settings.resetAction")}
          disabled={busy}
          onPress={() => void handleReset()}
        />
      </SettingsCard>
    </SettingsSection>;
  }

  const values = settings.values;
  const revision = settings.revision;
  const metadata: Metadata = defaultsToMetadata(values);

  async function save(next: Defaults, done?: () => void) {
    if (lock.current || busy) return;
    lock.current = true;
    try {
      const ok = await settings.save(next, revision);
      if (ok) done?.();
    } finally {
      lock.current = false;
    }
  }

  function slotSummary(slot: Slot, field: FieldKind): Summary {
    if (hasInvalidValue(metadata, slot, field)) return { text: t("summary.invalidConfig"), warn: true };
    const own = pinnedValue(metadata, slot, field);
    if (field === "model") {
      if (!own) return { text: slot === "default" ? t("summary.followMain") : t("summary.followDefaultModel") };
      const match = models?.find(m => m.id === own);
      if (match) return { text: match.label };
      return models
        ? { text: t("summary.unavailableValue", { value: shortId(own) }), warn: true }
        : { text: shortId(own) };
    }

    if (slot !== "default" && own === autoEffort) return { text: t("summary.autoEffort") };
    const target = models?.find(m => m.id === effectiveModelId(slot, metadata));
    if (!own) {
      const defEffort = slot !== "default" ? pinnedValue(metadata, "default", "effort") : undefined;
      if (!defEffort) return { text: t("summary.autoEffort") };
      const match = target?.levels.find(l => l.id === defEffort);
      if (models && target && !match) {
        return { text: t("summary.followDefaultUnsupported", { effort: defEffort }), warn: true };
      }
      return { text: t("summary.followDefaultWith", { label: match?.label ?? defEffort }) };
    }
    const match = target?.levels.find(l => l.id === own);
    if (match) return { text: match.label };
    return models
      ? { text: t("summary.unavailableValue", { value: own }), warn: true }
      : { text: own };
  }

  async function chooseSlot(value: string) {
    if (!picker || lock.current || busy) return;
    const own = pinnedValue(metadata, picker.slot, picker.field);
    const defaultEffort = pinnedValue(metadata, "default", "effort");
    const current = picker.field === "effort" && picker.slot !== "default" && own === autoEffort && !defaultEffort
      ? "" : (own ?? "");
    if (value === current) {
      setPicker(null);
      return;
    }
    try {
      const patch = patchSlot(picker.slot, picker.field, value, metadata, models ?? [], undefined, true);
      const next = applyDefaultsPatch(values, patch);
      await save(next, () => setPicker(null));
    } catch (error) {
      const message = error instanceof SlotPatchError
        ? (error.code === "unsupported-default-effort" ? t("error.unsupportedDefaultEffort") : t("error.unavailable"))
        : error instanceof Error ? error.message : t("error.saveFailed");
      toast.show(message, { variant: "error" });
    }
  }

  function PickerRow({ label, hint, summary, disabled, onPress }: {
    label: string; hint?: string; summary: Summary; disabled?: boolean; onPress(): void;
  }) {
    const off = !!disabled || busy;
    return <SettingsRow label={label} hint={hint}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("row.a11y", { label, value: summary.text })}
        disabled={off} accessibilityState={{ disabled: off }} onPress={onPress}
        style={({ pressed }) => ({
          minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "flex-end",
          paddingHorizontal: 10, paddingVertical: 8, gap: 6, borderRadius: 8,
          opacity: disabled ? 0.45 : 1, backgroundColor: pressed ? surface2 : undefined,
        })}>
        <Text numberOfLines={2} style={{ fontSize: size, textAlign: "right", flexShrink: 1,
          color: summary.warn ? statusWarning : foregroundMuted }}>{summary.text}</Text>
        <Icon name="ChevronRight" size={16} color={foregroundMuted} />
      </Pressable>
    </SettingsRow>;
  }

  const pickerTitle = !picker ? "" : picker.slot === "default"
    ? (picker.field === "model" ? t("row.defaultModel") : t("row.defaultEffort"))
    : (picker.field === "model"
      ? t("page.roleModel", { role: t(roleLabelKey[picker.slot]) })
      : t("page.roleEffort", { role: t(roleLabelKey[picker.slot]) }));

  const strategyOptions = strategies.map(id => ({
    value: id,
    label: id === "smart" ? t("strategy.smartRecommended") : t(`strategy.${strategyKey[id]}`),
  }));

  const defaultUnbound = isSlotUnboundInSettings("default", values);

  return <View style={{ gap: 16 }}>
    {settings.saveError && <View style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
      <Text style={{ color: statusDanger, fontSize: small }}>{settings.saveError}</Text>
    </View>}

    <SettingsSection title={t("settings.strategySection")}>
      <SettingsCard>
        <SettingsSelect<Strategy>
          label={t("row.strategy")}
          hint={t("settings.strategyHint")}
          value={values.strategy}
          options={strategyOptions}
          disabled={busy}
          onValueChange={next => {
            if (next !== values.strategy) void save({ ...values, strategy: next });
          }}
        />
        <PickerRow
          label={t("row.defaultModel")}
          hint={t("settings.childHint")}
          summary={slotSummary("default", "model")}
          onPress={() => setPicker({ slot: "default", field: "model" })}
        />
        <PickerRow
          label={t("row.defaultEffort")}
          hint={defaultUnbound ? t("settings.effortHint") : undefined}
          summary={slotSummary("default", "effort")}
          disabled={defaultUnbound && !pinnedValue(metadata, "default", "effort")}
          onPress={() => setPicker({ slot: "default", field: "effort" })}
        />
      </SettingsCard>
    </SettingsSection>

    <SettingsSection title={t("settings.rolesSection")} info={t("settings.rolesInfo")}>
      <View style={{ gap: 12 }}>
        {roles.map((role: Role) => {
          const roleUnbound = isSlotUnboundInSettings(role, values);
          return <SettingsCard key={role}>
            <SettingsRow label={t(roleLabelKey[role])} hint={t(roleHintKey[role])} />
            <PickerRow
              label={t("row.model")}
              summary={slotSummary(role, "model")}
              onPress={() => setPicker({ slot: role, field: "model" })}
            />
            <PickerRow
              label={t("row.effort")}
              hint={roleUnbound ? t("settings.roleEffortHint") : undefined}
              summary={slotSummary(role, "effort")}
              disabled={roleUnbound && !pinnedValue(metadata, role, "effort")}
              onPress={() => setPicker({ slot: role, field: "effort" })}
            />
          </SettingsCard>;
        })}
      </View>
    </SettingsSection>

    <SettingsSection title={t("settings.resetSection")}>
      <SettingsCard>
        <SettingsAction
          label={t("settings.resetLabel")}
          hint={t("settings.resetHint")}
          actionLabel={t("settings.resetAction")}
          disabled={busy || !hasConfiguredDefaults(values)}
          onPress={() => void handleReset()}
        />
      </SettingsCard>
    </SettingsSection>

    <Modal title={pickerTitle} open={picker !== null} onOpenChange={open => { if (!open) setPicker(null); }}>
      {picker && <Modal.Content scrollable={picker.field !== "model"} contentContainerStyle={{ padding: 8, gap: 0 }}>
        <ChildMenu
          key={`${picker.slot}:${picker.field}`}
          inSettings
          slot={picker.slot}
          kind={picker.field}
          metadata={metadata}
          models={models}
          saving={busy}
          failed={failed}
          retry={() => retry(n => n + 1)}
          choose={chooseSlot}
          theme={theme}
        />
      </Modal.Content>}
    </Modal>
  </View>;
}
