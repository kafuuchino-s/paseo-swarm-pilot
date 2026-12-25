import type { Strategy } from "./pilot";

// Separate metadata keys: switching strategy never erases model or role preferences.
export const modelKey = "swarm-pilot.child-model";
export const effortKey = "swarm-pilot.child-thinking";
export const roles = ["executor", "reviewer", "researcher"] as const;
export type Role = (typeof roles)[number];
export type Slot = "default" | Role;
export type FieldKind = "model" | "effort";
export const autoEffort = "@auto";

export type Metadata = Readonly<Record<string, unknown>>;
export type ChoiceKind = "default" | "follow-default" | "auto" | "option";
export type Choice = {
  id: string;
  label: string;
  kind?: ChoiceKind;
  inheritedLabel?: string;
  unsupportedEffort?: string;
};
export type Model = { id: string; label: string; levels: { id: string; label: string }[] };
export type ThinkingOptionLike = { id: string; label?: string };
export type ProviderModelEntry = {
  id: string;
  label?: string;
  isSelectable?: boolean;
  thinkingOptions?: readonly ThinkingOptionLike[];
};
export type ProviderEntry = {
  provider: string;
  enabled: boolean;
  status: string;
  models?: readonly ProviderModelEntry[];
};
export type CompactProviderSnapshot = {
  entries: readonly {
    provider: string;
    enabled?: boolean;
    status: string;
    models?: readonly (ProviderModelEntry & { thinkingSet?: number })[];
  }[];
  thinkingSets?: readonly {
    options: readonly ThinkingOptionLike[];
    defaultOptionId?: string;
  }[];
};
export type ProviderSnapshotLike = {
  entries?: readonly ProviderEntry[];
  compactSnapshot?: CompactProviderSnapshot;
  cwd?: string;
};

export type PatchErrorCode = "unavailable" | "unsupported-default-effort";

export class SlotPatchError extends Error {
  readonly code: PatchErrorCode;
  constructor(code: PatchErrorCode) {
    super(
      code === "unsupported-default-effort"
        ? "Selected model does not support the default thinking level."
        : "Option is no longer available.",
    );
    this.name = "SlotPatchError";
    this.code = code;
  }
}

export const delegates = (strategy: Strategy) => strategy !== "off" && strategy !== "persistent";
export const slotKey = (slot: Slot, kind: FieldKind) =>
  slot === "default"
    ? (kind === "model" ? modelKey : effortKey)
    : `swarm-pilot.role-${slot}-${kind === "model" ? "model" : "thinking"}`;

// Paseo stores the backend separately; the raw model ID can itself contain slashes.
export function mainModel({ provider, model }: { provider: string | null; model?: string | null }) {
  return provider && model ? `${provider}/${model}` : undefined;
}

export const shortId = (id: string) => id.split("/").at(-1) || id;

export function providerOf(id: string | undefined) {
  if (!id) return undefined;
  const slash = id.indexOf("/");
  return slash > 0 ? id.slice(0, slash) : undefined;
}

export function loadingProviders(entries: readonly ProviderEntry[]): Set<string> {
  const loading = new Set<string>();
  for (const entry of entries) {
    if (entry.enabled && entry.status === "loading" && entry.provider) loading.add(entry.provider);
  }
  return loading;
}


// Paseo Desktop 0.22.4+ configures DaemonClient with `providerSnapshots: "wire"`,
// leaving `entries` empty and placing providers + deduplicated thinkingSets in `compactSnapshot`.
export function snapshotEntries(snapshot: ProviderSnapshotLike | null | undefined): readonly ProviderEntry[] {
  if (!snapshot) return [];
  if (snapshot.entries && snapshot.entries.length > 0) return snapshot.entries;
  const compact = snapshot.compactSnapshot;
  if (!compact?.entries) return snapshot.entries ?? [];
  const sets = compact.thinkingSets ?? [];
  return compact.entries.map(entry => {
    const enabled = entry.enabled !== false;
    if (!entry.models) return { ...entry, enabled, models: undefined };
    return {
      ...entry,
      enabled,
      models: entry.models.map(model => {
        if (model.thinkingOptions !== undefined || model.thinkingSet === undefined) return model;
        const set = sets[model.thinkingSet];
        return set ? { ...model, thinkingOptions: set.options } : model;
      }),
    };
  });
}

export function pinnedValue(metadata: Metadata, slot: Slot, kind: FieldKind) {
  const value = metadata[slotKey(slot, kind)];
  if (typeof value !== "string" || !value) return undefined;
  if (kind === "effort" && slot === "default" && value === autoEffort) return undefined;
  return value;
}

export function hasInvalidValue(metadata: Metadata, slot: Slot, kind: FieldKind) {
  const value = metadata[slotKey(slot, kind)];
  if (value == null) return false;
  if (typeof value !== "string" || !value) return true;
  return kind === "effort" && slot === "default" && value === autoEffort;
}

export function inheritedModelId(slot: Slot, metadata: Metadata, main?: string) {
  return slot === "default" ? main : (pinnedValue(metadata, "default", "model") ?? main);
}

export function effectiveModelId(slot: Slot, metadata: Metadata, main?: string) {
  return pinnedValue(metadata, slot, "model") ?? inheritedModelId(slot, metadata, main);
}

export function effectiveEffortId(slot: Slot, metadata: Metadata) {
  const own = pinnedValue(metadata, slot, "effort");
  if (slot === "default") return own;
  if (own === autoEffort) return undefined;
  return own ?? pinnedValue(metadata, "default", "effort");
}

export function isRoleCustomized(role: Role, metadata: Metadata) {
  if (metadata[slotKey(role, "model")] != null) return true;
  const effort = metadata[slotKey(role, "effort")];
  if (effort == null) return false;
  if (effort === autoEffort && !pinnedValue(metadata, "default", "effort")) return false;
  return true;
}

export function resetRolesPatch(): Record<string, null> {
  const patch: Record<string, null> = {};
  for (const role of roles) {
    patch[slotKey(role, "model")] = null;
    patch[slotKey(role, "effort")] = null;
  }
  return patch;
}

function clearStaleRoleAuto(metadata: Metadata, patch: Record<string, string | null>) {
  for (const role of roles) {
    const roleEffort = slotKey(role, "effort");
    if (metadata[roleEffort] === autoEffort) patch[roleEffort] = null;
  }
}

export function catalog(entries: readonly ProviderEntry[]): Model[] {
  const models = new Map<string, Model>();
  for (const entry of entries) {
    if (!entry.enabled || entry.status !== "ready" || !entry.provider) continue;
    for (const model of entry.models ?? []) {
      if (!model.id || model.isSelectable === false) continue;
      const id = `${entry.provider}/${model.id}`;
      if (models.has(id)) continue;
      const levels = (model.thinkingOptions ?? []).filter(o => o.id).map(o => ({ id: o.id, label: o.label || o.id }));
      const name = model.label?.trim();
      const label = name && name !== id && name !== model.id ? name : shortId(id);
      models.set(id, { id, label, levels });
    }
  }
  return [...models.values()];
}

export function slotChoices(
  slot: Slot, kind: FieldKind, metadata: Metadata, models: Model[], query = "", main?: string,
): Choice[] {
  if (kind === "model") {
    const pinned = pinnedValue(metadata, slot, "model");
    const fallback = inheritedModelId(slot, metadata, main);
    const effort = effectiveEffortId(slot, metadata);
    const first: Choice = { id: "", label: "", kind: "default" };
    const items = new Map<string, Choice>();
    for (const { id, label, levels } of models) {
      const unsupportedEffort = effort && !levels.some(o => o.id === effort) ? effort : undefined;
      items.set(id, {
        id,
        label,
        kind: "option",
        ...(pinned !== id && unsupportedEffort ? { unsupportedEffort } : {}),
      });
      if (id === fallback) {
        first.inheritedLabel = label;
        if (pinned && unsupportedEffort) first.unsupportedEffort = unsupportedEffort;
      }
    }
    const match = query.trim().toLowerCase();
    return [first, ...[...items.values()].filter(o => `${o.id} ${o.label}`.toLowerCase().includes(match))];
  }

  const target = models.find(m => m.id === effectiveModelId(slot, metadata, main));
  const levels = target?.levels ?? [];
  const defaultEffort = pinnedValue(metadata, "default", "effort");
  const head: Choice[] = slot !== "default" && defaultEffort
    ? [
        {
          id: "",
          label: levels.find(l => l.id === defaultEffort)?.label ?? defaultEffort,
          kind: "follow-default",
          ...(target && !levels.some(l => l.id === defaultEffort) ? { unsupportedEffort: defaultEffort } : {}),
        },
        { id: autoEffort, label: "", kind: "auto" },
      ]
    : [{ id: "", label: "", kind: "auto" }];
  const match = query.trim().toLowerCase();
  return [
    ...head,
    ...levels
      .filter(o => `${o.id} ${o.label}`.toLowerCase().includes(match))
      .map(o => ({ id: o.id, label: o.label, kind: "option" as const })),
  ];
}

export function patchSlot(
  slot: Slot, kind: FieldKind, value: string, metadata: Metadata, models: Model[], main?: string,
  resetUnboundEffort = false,
): Record<string, string | null> {
  const options = slotChoices(slot, kind, metadata, models, "", main);
  const chosen = options.find(o => o.id === value);
  if (!chosen) throw new SlotPatchError("unavailable");
  if (kind === "effort" && slot !== "default" && value === "" && chosen.unsupportedEffort) {
    throw new SlotPatchError("unsupported-default-effort");
  }

  const targetKey = slotKey(slot, kind);
  if (kind === "effort") {
    if (slot !== "default" && value === autoEffort) {
      return { [targetKey]: pinnedValue(metadata, "default", "effort") ? autoEffort : null };
    }
    const patch: Record<string, string | null> = { [targetKey]: value || null };
    if (slot === "default" && !value) clearStaleRoleAuto(metadata, patch);
    return patch;
  }

  const patch: Record<string, string | null> = { [targetKey]: value || null };
  const effort = effectiveEffortId(slot, metadata);
  const nextModelId = value || inheritedModelId(slot, metadata, main);
  const target = models.find(m => m.id === nextModelId);
  if (effort && ((resetUnboundEffort && !nextModelId) || (target && !target.levels.some(o => o.id === effort)))) {
    const effortTarget = slotKey(slot, "effort");
    patch[effortTarget] = slot !== "default" && pinnedValue(metadata, "default", "effort") ? autoEffort : null;
    if (slot === "default") clearStaleRoleAuto(metadata, patch);
  }
  return patch;
}
