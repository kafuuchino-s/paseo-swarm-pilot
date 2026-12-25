import {
  autoEffort, catalog, delegates, effectiveModelId, hasInvalidValue, loadingProviders, mainModel, pinnedValue,
  providerOf, roles, snapshotEntries, type Metadata, type Model, type ProviderEntry, type ProviderSnapshotLike,
  type Role, type Slot,
} from "../shared/children";
import type { Strategy } from "../shared/pilot";

export type LaunchSpec =
  | { provider: string; thinkingOptions: string[]; thinkingOptionId?: string }
  | { blocked: true };

export type RoleLaunches = Record<Role, LaunchSpec>;

export type ProviderSnapshot = ProviderSnapshotLike;
export type ProviderCatalogSource =
  | (() => Promise<ProviderSnapshot>)
  | {
      snapshot(): Promise<ProviderSnapshot>;
      waitForReady?(options?: { timeoutMs?: number }): Promise<ProviderSnapshot>;
      subscribe?(handler: (update: ProviderSnapshot) => void): () => void;
    };

export type ChildPolicyOptions = {
  signal?: AbortSignal;
  timeoutMs?: number;
};

const blocked: LaunchSpec = { blocked: true };
const defaultWaitTimeoutMs = 15_000;

function neededProviders(metadata: Metadata, main: string | undefined): Set<string> {
  const needed = new Set<string>();
  const slots: Slot[] = ["default", ...roles];
  for (const slot of slots) {
    const provider = providerOf(effectiveModelId(slot, metadata, main));
    if (provider) needed.add(provider);
  }
  return needed;
}

function hasNeededLoading(entries: readonly ProviderEntry[], needed: ReadonlySet<string>) {
  if (needed.size === 0) return false;
  const loading = loadingProviders(entries);
  for (const provider of needed) {
    if (loading.has(provider)) return true;
  }
  return false;
}

async function resolveSnapshot(
  source: ProviderCatalogSource,
  needed: ReadonlySet<string>,
  options?: ChildPolicyOptions,
): Promise<ProviderSnapshot> {
  if (typeof source === "function") return await source();
  const first = await source.snapshot();
  if (!hasNeededLoading(snapshotEntries(first), needed) || options?.signal?.aborted) return first;

  const timeoutMs = options?.timeoutMs ?? defaultWaitTimeoutMs;

  if (typeof source.subscribe === "function") {
    const waited = await new Promise<ProviderSnapshot | null>(resolve => {
      let done = false;
      let latest = first;
      let unsubscribe: (() => void) | undefined;
      const finish = (snap: ProviderSnapshot | null) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        unsubscribe?.();
        options?.signal?.removeEventListener("abort", onAbort);
        resolve(snap);
      };
      const onAbort = () => finish(latest);
      options?.signal?.addEventListener("abort", onAbort, { once: true });
      const timer = setTimeout(() => finish(latest), timeoutMs);

      try {
        unsubscribe = source.subscribe!(update => {
          if (update.cwd !== first.cwd) return;
          latest = update;
          if (!hasNeededLoading(snapshotEntries(update), needed)) finish(update);
        });
      } catch {
        finish(null);
        return;
      }

      // Close the race window if a needed provider finished between `first` and `subscribe`.
      void source.snapshot().then(snap => {
        if (done) return;
        latest = snap;
        if (!hasNeededLoading(snapshotEntries(snap), needed)) finish(snap);
      }).catch(() => {});
    });
    if (waited) return waited;
  }

  if (typeof source.waitForReady === "function") {
    try {
      return await source.waitForReady({ timeoutMs });
    } catch {
      try {
        return await source.snapshot();
      } catch {
        return first;
      }
    }
  }

  return first;
}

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
  source: ProviderCatalogSource,
  options?: ChildPolicyOptions,
): Promise<{ childLaunch?: LaunchSpec; roleLaunches?: RoleLaunches }> {
  if (!delegates(strategy)) return {};
  const main = mainModel(root);
  let models: Model[];
  try {
    models = catalog(snapshotEntries(await resolveSnapshot(source, neededProviders(metadata, main), options)));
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
