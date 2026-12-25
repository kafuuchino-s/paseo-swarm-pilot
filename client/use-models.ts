import { useEffect, useState } from "react";
import {
  catalog, loadingProviders, snapshotEntries, type Model, type ProviderEntry, type ProviderSnapshotLike,
} from "../shared/children";

export type ClientProviderSnapshot = ProviderSnapshotLike;
export type ClientProviders = {
  snapshot(): Promise<ClientProviderSnapshot>;
  waitForReady?(options?: { timeoutMs?: number }): Promise<ClientProviderSnapshot>;
  subscribe?(handler: (update: ClientProviderSnapshot) => void): () => void;
};

export type CatalogUpdate = {
  models: Model[] | null;
  loading: ReadonlySet<string>;
  failed: boolean;
};

const emptyLoading: ReadonlySet<string> = new Set();

export function observeModelCatalog(
  providers: ClientProviders,
  onChange: (state: CatalogUpdate) => void,
  waitTimeoutMs = 30_000,
) {
  let alive = true;
  let settled = false;
  let snapshotCwd: string | undefined;
  const pendingUpdates = new Map<string | undefined, readonly ProviderEntry[]>();
  let unsubscribe: (() => void) | undefined;

  const apply = (entries: readonly ProviderEntry[]) => {
    if (!alive) return;
    onChange({
      models: catalog(entries),
      loading: loadingProviders(entries),
      failed: false,
    });
  };

  if (typeof providers.subscribe === "function") {
    try {
      unsubscribe = providers.subscribe(update => {
        if (!alive) return;
        const entries = snapshotEntries(update);
        if (!settled) {
          pendingUpdates.set(update.cwd, entries);
          return;
        }
        if (update.cwd !== snapshotCwd) return;
        apply(entries);
      });
    } catch {
      unsubscribe = undefined;
    }
  }

  void providers.snapshot().then(snapshot => {
    if (!alive) return;
    settled = true;
    snapshotCwd = snapshot.cwd;
    const entries = pendingUpdates.get(snapshotCwd) ?? snapshotEntries(snapshot);
    pendingUpdates.clear();
    apply(entries);

    if (!unsubscribe && loadingProviders(entries).size > 0 && typeof providers.waitForReady === "function") {
      void providers.waitForReady({ timeoutMs: waitTimeoutMs }).then(ready => {
        apply(snapshotEntries(ready));
      }).catch(() => {
        if (!alive) return;
        void providers.snapshot().then(latest => apply(snapshotEntries(latest))).catch(() => {});
      });
    }
  }).catch(() => {
    if (!alive) return;
    settled = true;
    pendingUpdates.clear();
    onChange({ models: null, loading: emptyLoading, failed: true });
  });

  return () => {
    alive = false;
    unsubscribe?.();
  };
}

export function useModelCatalog(providers: ClientProviders, active = true) {
  const [state, setState] = useState<CatalogUpdate>({
    models: null,
    loading: emptyLoading,
    failed: false,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!active) {
      setState({ models: null, loading: emptyLoading, failed: false });
      return;
    }
    setState(prev => (prev.failed ? { ...prev, failed: false } : prev));
    return observeModelCatalog(providers, setState);
  }, [active, providers, attempt]);

  return {
    ...state,
    retry: () => setAttempt(n => n + 1),
  };
}
