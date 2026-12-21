import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";
import { autoEffort, effortKey, modelKey, roles, slotKey, type Metadata, type Slot } from "./children";
import { key, strategySchema, type Strategy } from "./pilot";

export const followDefault = "@default";

const optionalModel = z.string().min(1).refine(v => v !== followDefault).nullable().default(null);
const optionalDefaultEffort = z
  .string()
  .min(1)
  .refine(v => v !== followDefault && v !== autoEffort)
  .nullable()
  .default(null);
const optionalRoleEffort = z.string().min(1).refine(v => v !== followDefault).nullable().default(null);

export const defaultsSchema = z.object({
  strategy: strategySchema.default("off"),
  childModel: optionalModel,
  childThinking: optionalDefaultEffort,
  executorModel: optionalModel,
  executorThinking: optionalRoleEffort,
  reviewerModel: optionalModel,
  reviewerThinking: optionalRoleEffort,
  researcherModel: optionalModel,
  researcherThinking: optionalRoleEffort,
});

export type Defaults = z.infer<typeof defaultsSchema>;
export const emptyDefaults: Defaults = defaultsSchema.parse({});

export const defaultsSettings = defineSettings({
  id: "defaults",
  scope: "host",
  version: 1,
  schema: defaultsSchema,
});

type SlotField = Exclude<keyof Defaults, "strategy">;

const slotFields: ReadonlyArray<readonly [string, SlotField]> = [
  [modelKey, "childModel"],
  [effortKey, "childThinking"],
  [slotKey("executor", "model"), "executorModel"],
  [slotKey("executor", "effort"), "executorThinking"],
  [slotKey("reviewer", "model"), "reviewerModel"],
  [slotKey("reviewer", "effort"), "reviewerThinking"],
  [slotKey("researcher", "model"), "researcherModel"],
  [slotKey("researcher", "effort"), "researcherThinking"],
];

const keyToField = new Map<string, SlotField>(slotFields);

export function hasConfiguredDefaults(defaults: Defaults): boolean {
  if (defaults.strategy !== "off") return true;
  return slotFields.some(([, field]) => defaults[field] !== null);
}

export function defaultsToMetadata(defaults: Defaults): Metadata {
  const metadata: Record<string, string> = {};
  for (const [metaKey, field] of slotFields) {
    const value = defaults[field];
    if (value !== null) metadata[metaKey] = value;
  }
  return metadata;
}

export function applyDefaultsPatch(defaults: Defaults, patch: Record<string, string | null>): Defaults {
  const next: Defaults = { ...defaults };
  for (const [metaKey, value] of Object.entries(patch)) {
    const field = keyToField.get(metaKey);
    if (field) next[field] = value || null;
  }
  return next;
}

// Merge host defaults with per-conversation metadata overrides.
// Explicit "@default" (any slot) and "@auto" (default thinking) clear an inherited host value.
export function mergeDefaults(agentMetadata: Metadata, defaults: Defaults): Metadata {
  const merged: Record<string, unknown> = {};
  for (const [metaKey, field] of slotFields) {
    const raw = agentMetadata[metaKey];
    if (raw == null) {
      const inherited = defaults[field];
      if (inherited !== null) merged[metaKey] = inherited;
      continue;
    }
    if (raw === followDefault) continue;
    if (metaKey === effortKey && raw === autoEffort) continue;
    merged[metaKey] = raw;
  }
  return merged;
}

// Translate a patch computed against merged metadata into a minimal per-conversation metadata patch.
export function encodeOverridePatch(
  patch: Record<string, string | null>,
  defaults: Defaults,
): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const [metaKey, target] of Object.entries(patch)) {
    const field = keyToField.get(metaKey);
    if (!field) {
      out[metaKey] = target;
      continue;
    }
    const base = defaults[field];
    if (target === null) {
      out[metaKey] = base === null ? null : (metaKey === effortKey ? autoEffort : followDefault);
    } else {
      out[metaKey] = target === base ? null : target;
    }
  }
  return out;
}

export function encodeStrategyOverride(value: Strategy, defaults: Defaults): Record<string, string | null> {
  return { [key]: value === defaults.strategy ? null : value };
}

export function hasConversationOverrides(agentMetadata: Metadata): boolean {
  if (agentMetadata[key] != null) return true;
  return slotFields.some(([metaKey]) => agentMetadata[metaKey] != null);
}

export function clearConversationOverridesPatch(): Record<string, null> {
  const patch: Record<string, null> = { [key]: null };
  for (const [metaKey] of slotFields) patch[metaKey] = null;
  return patch;
}

export function resetRolesOverridePatch(defaults: Defaults): Record<string, string | null> {
  const raw: Record<string, null> = {};
  for (const role of roles) {
    raw[slotKey(role, "model")] = null;
    raw[slotKey(role, "effort")] = null;
  }
  return encodeOverridePatch(raw, defaults);
}

export function isSlotUnboundInSettings(slot: Slot, defaults: Defaults): boolean {
  if (slot === "default") return defaults.childModel === null;
  const field = keyToField.get(slotKey(slot, "model"));
  return (field ? defaults[field] : null) === null && defaults.childModel === null;
}
