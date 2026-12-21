import {
  autoEffort, catalog, delegates, hasInvalidValue, mainModel, pinnedValue, roles, type Metadata, type Model,
  type ProviderEntry, type Role, type Slot,
} from "../shared/children";
import type { Strategy } from "../shared/pilot";

export type LaunchSpec =
  | { provider: string; thinkingOptions: string[]; thinkingOptionId?: string }
  | { blocked: true };

export type RoleLaunches = Record<Role, LaunchSpec>;

const blocked: LaunchSpec = { blocked: true };

function resolveSlot(slot: Slot, metadata: Metadata, main: string | undefined, models: Model[]): LaunchSpec {
  if (hasInvalidValue(metadata, slot, "model") || hasInvalidValue(metadata, slot, "effort")) return blocked;

  const ownModel = pinnedValue(metadata, slot, "model");
  if (slot !== "default" && !ownModel && hasInvalidValue(metadata, "default", "model")) return blocked;
  const provider = ownModel ?? pinnedValue(metadata, "default", "model") ?? main;
  if (!provider) return blocked;

  const ownEffort = pinnedValue(metadata, slot, "effort");
  let thinkingOptionId: string | undefined;
  if (slot === "default") {
    thinkingOptionId = ownEffort;
  } else if (ownEffort === autoEffort) {
    thinkingOptionId = undefined;
  } else if (ownEffort) {
    thinkingOptionId = ownEffort;
  } else {
    if (hasInvalidValue(metadata, "default", "effort")) return blocked;
    thinkingOptionId = pinnedValue(metadata, "default", "effort");
  }

  const model = models.find(m => m.id === provider);
  if (!model || (thinkingOptionId && !model.levels.some(level => level.id === thinkingOptionId))) return blocked;
  return {
    provider,
    thinkingOptions: model.levels.map(o => o.id),
    ...(thinkingOptionId && { thinkingOptionId }),
  };
}

// Only expose catalog-confirmed IDs. A stale preference must never silently substitute another model.
export async function childPolicy(
  strategy: Strategy,
  metadata: Metadata,
  root: Parameters<typeof mainModel>[0],
  snapshot: () => Promise<{ entries: readonly ProviderEntry[] }>,
): Promise<{ childLaunch?: LaunchSpec; roleLaunches?: RoleLaunches }> {
  if (!delegates(strategy)) return {};
  const main = mainModel(root);
  let models: Model[];
  try {
    models = catalog((await snapshot()).entries);
  } catch {
    return {
      childLaunch: blocked,
      roleLaunches: { executor: blocked, reviewer: blocked, researcher: blocked },
    };
  }
  const childLaunch = resolveSlot("default", metadata, main, models);
  const roleLaunches = Object.fromEntries(
    roles.map(role => [role, resolveSlot(role, metadata, main, models)]),
  ) as RoleLaunches;
  return { childLaunch, roleLaunches };
}
