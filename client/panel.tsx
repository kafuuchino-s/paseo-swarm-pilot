import { usePaseo, useTranslation, type PluginComposer, type PluginComposerItemProps } from "@getpaseo/plugin/client";
import { Icon, Modal, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { key, selection, type Strategy } from "../shared/pilot";
import {
  autoEffort, catalog, delegates, effectiveModelId, hasInvalidValue, isRoleCustomized, mainModel, patchSlot,
  pinnedValue, roles, shortId, SlotPatchError, type FieldKind, type Model, type Role, type Slot,
} from "../shared/children";
import {
  clearConversationOverridesPatch, emptyDefaults, encodeOverridePatch, encodeStrategyOverride,
  hasConfiguredDefaults, hasConversationOverrides, mergeDefaults, resetRolesOverridePatch, type Defaults,
} from "../shared/settings";
import { ChildMenu, ChoiceRow } from "./child-menu";
import { messages, roleHintKey, roleLabelKey, strategyKey } from "./messages";

const strategies: Strategy[] = ["off", "smart", "ultra", "persistent", "orchestrator", "swarm", "orchestrator+swarm", "boost"];

type Page =
  | null
  | { kind: "strategy" }
  | { kind: "roles" }
  | { kind: "slot"; slot: Slot; field: FieldKind };

type Summary = { text: string; warn?: boolean };
type Props = Pick<PluginComposerItemProps, "theme"> & {
  composer: PluginComposer;
  defaults?: Defaults;
  showTitle?: boolean;
  open?: boolean;
};

const pageKey = (page: Page) =>
  !page ? "home" : page.kind === "slot" ? `${page.slot}:${page.field}` : page.kind;

export function PilotPanel({ composer, defaults = emptyDefaults, theme, showTitle, open = true }: Props) {
  const { providers } = usePaseo();
  const { t } = useTranslation(messages);
  const toast = useToast();
  const [page, setPage] = useState<Page>(null);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const [models, setModels] = useState<Model[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const rawMetadata = composer.agent.metadata;
  const metadata = mergeDefaults(rawMetadata, defaults);
  const main = mainModel(composer.agent);
  const strategy = selection(rawMetadata[key], defaults.strategy);
  const enabled = delegates(strategy);
  const { foreground, foregroundMuted, surface2, statusWarning } = theme.colors;
  const size = theme.fontSize?.base ?? 14;
  const small = theme.fontSize?.sm ?? 12;

  const strategyLabel = (id: Strategy) => t(`strategy.${strategyKey[id]}`);
  const pageHeading = (current: Exclude<Page, null>) => {
    if (current.kind === "strategy") return t("row.strategy");
    if (current.kind === "roles") return t("row.roles");
    if (current.slot === "default") return current.field === "model" ? t("row.defaultModel") : t("row.defaultEffort");
    const role = t(roleLabelKey[current.slot]);
    return current.field === "model" ? t("page.roleModel", { role }) : t("page.roleEffort", { role });
  };

  const back = () => setPage(current =>
    current?.kind === "slot" && current.slot !== "default" ? { kind: "roles" } : null);

  useEffect(() => {
    if (!open) {
      setPage(null);
      setModels(null);
      return;
    }
    let active = true;
    setFailed(false);
    providers.snapshot().then(snapshot => {
      if (active) setModels(catalog(snapshot.entries));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [open, providers, attempt]);

  useEffect(() => {
    if (!enabled && page && page.kind !== "strategy") setPage(null);
  }, [enabled, page]);

  async function commit(patch: Record<string, string | null>, done?: () => void) {
    if (lock.current) return;
    lock.current = true;
    setSaving(true);
    try {
      await composer.setMetadata(patch);
      done?.();
    } catch (error) {
      toast.show(error instanceof Error ? error.message : t("error.saveFailed"), { variant: "error" });
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  async function choose(value: string) {
    if (!page || page.kind === "roles" || lock.current) return;
    if (page.kind !== "strategy" && !enabled) return;
    if (page.kind === "strategy") {
      if (value === strategy) return back();
      return commit(encodeStrategyOverride(value as Strategy, defaults), back);
    }
    const own = pinnedValue(metadata, page.slot, page.field);
    const defaultEffort = pinnedValue(metadata, "default", "effort");
    const current = page.field === "effort" && page.slot !== "default" && own === autoEffort && !defaultEffort
      ? "" : (own ?? "");
    if (value === current) return back();
    try {
      const patch = patchSlot(page.slot, page.field, value, metadata, models ?? [], main);
      await commit(encodeOverridePatch(patch, defaults), back);
    } catch (error) {
      const message = error instanceof SlotPatchError
        ? (error.code === "unsupported-default-effort" ? t("error.unsupportedDefaultEffort") : t("error.unavailable"))
        : error instanceof Error ? error.message : t("error.saveFailed");
      toast.show(message, { variant: "error" });
    }
  }

  function slotSummary(slot: Slot, field: FieldKind): Summary {
    if (hasInvalidValue(metadata, slot, field)) return { text: t("summary.invalidConfig"), warn: true };
    const own = pinnedValue(metadata, slot, field);
    if (field === "model") {
      if (!own) {
        if (slot === "default" && main && models && !models.some(m => m.id === main)) {
          return { text: t("summary.followMainUnavailable"), warn: true };
        }
        return { text: slot === "default" ? t("summary.followMain") : t("summary.followDefaultModel") };
      }
      const match = models?.find(m => m.id === own);
      if (match) return { text: match.label };
      return models
        ? { text: t("summary.unavailableValue", { value: shortId(own) }), warn: true }
        : { text: shortId(own) };
    }

    const target = models?.find(m => m.id === effectiveModelId(slot, metadata, main));
    if (slot !== "default" && own === autoEffort) return { text: t("summary.autoEffort") };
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

  function rolesSummary(): Summary {
    const customized = roles.filter(r => isRoleCustomized(r, metadata));
    const warned = customized.filter(r => slotSummary(r, "model").warn || slotSummary(r, "effort").warn);
    if (warned.length > 0) return { text: t("summary.rolesUnavailable", { count: warned.length }), warn: true };
    if (customized.length > 0) return { text: t("summary.rolesCustomized", { count: customized.length }) };
    return { text: t("summary.followDefault") };
  }

  function NavRow({ label, value, disabled, onPress, compact }: {
    label: string; value: Summary; disabled?: boolean; onPress(): void; compact?: boolean;
  }) {
    const off = !!disabled || saving;
    return <Pressable accessibilityRole="button" accessibilityLabel={t("row.a11y", { label, value: value.text })}
      disabled={off} accessibilityState={{ disabled: off }} onPress={onPress}
      style={({ pressed }) => ({
        minHeight: compact ? 44 : 48, flexDirection: "row", alignItems: "center",
        paddingHorizontal: 10, paddingVertical: compact ? 8 : 10, gap: 8, borderRadius: 8,
        opacity: disabled ? 0.45 : 1, backgroundColor: pressed ? surface2 : undefined,
      })}>
      <Text style={{ color: foreground, fontSize: size, flexShrink: 1 }}>{label}</Text>
      <Text numberOfLines={2} style={{ flex: 1, textAlign: "right", fontSize: size,
        color: value.warn ? statusWarning : foregroundMuted }}>{value.text}</Text>
      <Icon name="ChevronRight" size={16} color={foregroundMuted} />
    </Pressable>;
  }

  const customizedAny = roles.some(r => isRoleCustomized(r, metadata));
  const overriddenAny = hasConversationOverrides(rawMetadata) && hasConfiguredDefaults(defaults);
  const isModelPicker = page?.kind === "slot" && page.field === "model";

  const content = page === null ? <>
    {showTitle && <Text accessibilityRole="header" style={{ color: foreground, fontSize: size,
      fontWeight: "600", padding: 10 }}>Swarm Pilot</Text>}
    <NavRow label={t("row.strategy")} value={{ text: strategyLabel(strategy) }} onPress={() => setPage({ kind: "strategy" })} />
    <NavRow label={t("row.defaultModel")} value={slotSummary("default", "model")} disabled={!enabled}
      onPress={() => setPage({ kind: "slot", slot: "default", field: "model" })} />
    <NavRow label={t("row.defaultEffort")} value={slotSummary("default", "effort")} disabled={!enabled}
      onPress={() => setPage({ kind: "slot", slot: "default", field: "effort" })} />
    <NavRow label={t("row.roles")} value={rolesSummary()} disabled={!enabled}
      onPress={() => setPage({ kind: "roles" })} />
    {overriddenAny && <Pressable accessibilityRole="button" accessibilityLabel={t("row.resetToGlobal")}
      disabled={saving} accessibilityState={{ disabled: saving }}
      onPress={() => void commit(clearConversationOverridesPatch())}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", alignItems: "center",
        marginTop: 4, borderRadius: 8, backgroundColor: pressed ? surface2 : undefined })}>
      <Text style={{ color: foregroundMuted, fontSize: small }}>{t("row.resetToGlobal")}</Text>
    </Pressable>}
  </> : <>
    <Pressable accessibilityRole="button"
      accessibilityLabel={page.kind === "slot" && page.slot !== "default" ? t("page.backToRoles") : t("page.backToHome")}
      disabled={saving} onPress={back}
      style={({ pressed }) => ({ minHeight: 44, flexDirection: "row", alignItems: "center", paddingHorizontal: 6,
        gap: 6, borderRadius: 8, backgroundColor: pressed ? surface2 : undefined })}>
      <Icon name="ChevronLeft" size={18} color={foreground} />
      <Text style={{ color: foreground, fontWeight: "600", fontSize: size }}>{pageHeading(page)}</Text>
    </Pressable>
    {page.kind === "strategy" ? strategies.map(id => <ChoiceRow key={id} theme={theme} saving={saving}
      checked={id === strategy}
      item={{ id, label: id === "smart" ? t("strategy.smartRecommended") : strategyLabel(id) }}
      choose={choose} />)
      : page.kind === "roles" ? enabled && <>
        {roles.map((role: Role) => <View key={role} style={{ paddingTop: 8 }}>
          <View style={{ paddingHorizontal: 10, paddingBottom: 4, gap: 2 }}>
            <Text accessibilityRole="header" style={{ color: foreground, fontWeight: "600", fontSize: size }}>
              {t(roleLabelKey[role])}
            </Text>
            <Text style={{ color: foregroundMuted, fontSize: small }}>{t(roleHintKey[role])}</Text>
          </View>
          <NavRow compact label={t("row.model")} value={slotSummary(role, "model")}
            onPress={() => setPage({ kind: "slot", slot: role, field: "model" })} />
          <NavRow compact label={t("row.effort")} value={slotSummary(role, "effort")}
            onPress={() => setPage({ kind: "slot", slot: role, field: "effort" })} />
        </View>)}
        {customizedAny && <Pressable accessibilityRole="button" accessibilityLabel={t("row.resetRoles")}
          disabled={saving} accessibilityState={{ disabled: saving }}
          onPress={() => void commit(resetRolesOverridePatch(defaults))}
          style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", alignItems: "center",
            marginTop: 8, borderRadius: 8, backgroundColor: pressed ? surface2 : undefined })}>
          <Text style={{ color: foregroundMuted, fontSize: small }}>{t("row.resetRoles")}</Text>
        </Pressable>}
      </>
      : enabled && <ChildMenu key={pageKey(page)} slot={page.slot} kind={page.field} main={main} theme={theme}
        metadata={metadata} models={models} saving={saving} failed={failed}
        retry={() => retry(n => n + 1)} choose={choose} />}
  </>;

  // The searchable FlatList owns scrolling; other draft pages use the host's auto-sized modal body.
  if (composer.context !== "agent") return <Modal.Content scrollable={!isModelPicker}
    contentContainerStyle={{ padding: 8, gap: 0 }}>{content}</Modal.Content>;
  if (isModelPicker) return <View style={{ flexShrink: 1, padding: 6 }}>{content}</View>;
  return <ScrollView key={pageKey(page)} style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 6 }}>
    {content}
  </ScrollView>;
}
