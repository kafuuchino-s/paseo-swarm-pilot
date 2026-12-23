import { useTranslation, type PluginComposerItemProps } from "@getpaseo/plugin/client";
import { FlatList, Icon, TextInput } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  autoEffort, effectiveModelId, inheritedModelId, pinnedValue, providerOf, slotChoices, type Choice, type FieldKind,
  type Metadata, type Model, type Slot,
} from "../shared/children";
import { messages } from "./messages";

type SelectionProps = Pick<PluginComposerItemProps, "theme"> & {
  saving: boolean;
  choose(id: string): Promise<void>;
};

export type DisplayChoice = { id: string; label: string; description?: string };
type RowProps = SelectionProps & { item: DisplayChoice; checked: boolean; showId?: boolean };

export function ChoiceRow({ theme, item, checked, saving, choose, showId }: RowProps) {
  const { foreground, foregroundMuted, surface2, statusWarning } = theme.colors;
  const small = theme.fontSize?.sm ?? 12;
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: checked, disabled: saving }}
    disabled={saving} onPress={() => choose(item.id)}
    style={({ pressed }) => ({ minHeight: 44, flexDirection: "row", alignItems: "center", padding: 10,
      gap: 8, borderRadius: 8, backgroundColor: checked || pressed ? surface2 : undefined })}>
    <View style={{ flex: 1, gap: 3 }}>
      <Text style={{ color: foreground, fontSize: theme.fontSize?.base ?? 14 }}>{item.label}</Text>
      {showId && <Text style={{ color: foregroundMuted, fontSize: small }}>{item.id}</Text>}
      {item.description && <Text style={{ color: statusWarning, fontSize: small }}>{item.description}</Text>}
    </View>
    {checked && <Icon name="Check" size={16} color={foreground} />}
  </Pressable>;
}

type Props = SelectionProps & {
  slot: Slot;
  kind: FieldKind;
  metadata: Metadata;
  main?: string;
  models: Model[] | null;
  loading?: ReadonlySet<string>;
  failed: boolean;
  inSettings?: boolean;
  retry(): void;
};

export function ChildMenu({ slot, kind, main, metadata, models, loading, failed, inSettings, retry, ...row }: Props) {
  const { t } = useTranslation(messages);
  const [query, setQuery] = useState("");
  const rawItems = slotChoices(slot, kind, metadata, models ?? [], query, main);
  const own = pinnedValue(metadata, slot, kind);
  const defaultEffort = pinnedValue(metadata, "default", "effort");
  const current = kind === "effort" && slot !== "default" && own === autoEffort && !defaultEffort
    ? "" : (own ?? "");

  const formatChoice = (item: Choice): DisplayChoice => {
    if (kind === "model") {
      if (item.kind === "default") {
        const label = item.inheritedLabel
          ? (slot === "default"
            ? t("summary.followMainWith", { label: item.inheritedLabel })
            : t("summary.followDefaultModelWith", { label: item.inheritedLabel }))
          : (slot === "default" ? t("summary.followMain") : t("summary.followDefaultModel"));
        return {
          id: item.id,
          label,
          description: item.unsupportedEffort ? t("picker.warnEffortReset", { effort: item.unsupportedEffort }) : undefined,
        };
      }
      return {
        id: item.id,
        label: item.label,
        description: item.unsupportedEffort ? t("picker.warnEffortReset", { effort: item.unsupportedEffort }) : undefined,
      };
    }

    if (item.kind === "auto") return { id: item.id, label: t("summary.autoEffort") };
    if (item.kind === "follow-default") {
      return {
        id: item.id,
        label: t("summary.followDefaultWith", { label: item.label }),
        description: item.unsupportedEffort
          ? t("picker.warnModelUnsupportedEffort", { effort: item.unsupportedEffort }) : undefined,
      };
    }
    return { id: item.id, label: item.label };
  };

  const items = rawItems.map(formatChoice);
  const isProviderLoading = (modelId?: string) => {
    const provider = providerOf(modelId);
    return !!provider && !!loading?.has(provider);
  };
  if (kind === "model" && models) {
    const inherited = inheritedModelId(slot, metadata, main);
    const inheritedLoading = isProviderLoading(inherited);
    if (inSettings) {
      if (slot !== "default" && inherited && !inheritedLoading && !models.some(m => m.id === inherited)) {
        items[0].description = t("picker.warnDefaultModelUnavailable");
      }
    } else if (!inherited || (!inheritedLoading && !models.some(m => m.id === inherited))) {
      items[0].description = slot === "default"
        ? t("picker.warnMainModelUnknown")
        : t("picker.warnDefaultModelUnavailable");
    }
  }

  const { foreground, foregroundMuted, surface2 } = row.theme.colors;
  const headCount = kind === "effort" && slot !== "default" && defaultEffort ? 2 : 1;
  const catalogLoading = !models
    || (kind === "model" && !!loading && loading.size > 0)
    || (kind === "effort" && isProviderLoading(effectiveModelId(slot, metadata, main)));
  const info = failed ? t("picker.catalogFailed") : catalogLoading ? t("picker.catalogLoading") : items.length === headCount
    ? kind === "effort" ? t("picker.noEffortOptions") : t("picker.noMatchingModels")
    : null;
  const hint = info ? <Text style={{ color: foregroundMuted, padding: 10 }}>{info}</Text> : null;
  const notice = failed ? <Pressable accessibilityRole="button" onPress={retry} style={{ minHeight: 44 }}>{hint}</Pressable> : hint;

  if (kind === "effort") return <>
    {items.map(item => <ChoiceRow key={item.id} {...row} item={item} checked={item.id === current} />)}
    {notice}
  </>;

  const groups = new Map<string, DisplayChoice[]>();
  for (const item of items) {
    const provider = item.id.split("/", 1)[0];
    if (!groups.has(provider)) groups.set(provider, []);
    groups.get(provider)!.push(item);
  }
  const data = [...groups].flatMap(([provider, group]) => group.map((item, index) => ({
    item, heading: index === 0 ? provider.toUpperCase() : "",
  })));
  return <>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10,
      backgroundColor: surface2, borderRadius: 8, marginVertical: 4 }}>
      <Icon name="Search" size={16} color={foregroundMuted} />
      <TextInput value={query} onChangeText={setQuery} placeholder={t("picker.searchPlaceholder")}
        placeholderTextColor={foregroundMuted} accessibilityLabel={t("picker.searchA11y")}
        autoCapitalize="none" autoCorrect={false} style={{ color: foreground, flex: 1, minHeight: 44 }} />
    </View>
    <FlatList key={query.trim() ? "results" : "all"} data={data} keyExtractor={({ item }) => ":" + item.id}
      keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }} ListFooterComponent={notice}
      renderItem={({ item: { item, heading } }) => <>
        {!!heading && <Text accessibilityRole="header" style={{ color: foregroundMuted, fontWeight: "600",
          fontSize: row.theme.fontSize?.sm ?? 12, paddingHorizontal: 10, paddingTop: 12, paddingBottom: 4 }}>{heading}</Text>}
        <ChoiceRow {...row} item={item} checked={item.id === current} showId={!!item.id} />
      </>} />
  </>;
}
