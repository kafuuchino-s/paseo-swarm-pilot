import assert from "node:assert/strict";
import test from "node:test";
import {
  autoEffort, catalog, effortKey, isRoleCustomized, loadingProviders, modelKey, patchSlot, providerOf,
  resetRolesPatch, roles, slotChoices, slotKey, SlotPatchError, snapshotEntries, type ProviderEntry,
} from "../shared/children";
import { childPolicy } from "./children";

const ready = {
  enabled: true, status: "ready", provider: "pi", models: [
    { id: "vendor/cheap", label: "Budget Model", thinkingOptions: [{ id: "low", label: "Low" }, { id: "high", label: "High" }] },
    { id: "vendor/pro", label: "Pro Model", thinkingOptions: [{ id: "high", label: "High" }, { id: "xhigh", label: "XHigh" }] },
    { id: "simple" },
    { id: "hidden", isSelectable: false },
  ],
};
const entries = [
  ready,
  { ...ready, provider: "disabled", enabled: false },
  { ...ready, provider: "loading", status: "loading" },
  { ...ready, provider: "other", models: [{ id: "vendor/cheap", thinkingOptions: [{ id: "off", label: "Off" }] }] },
];
const models = catalog(entries);
const fixed = { [modelKey]: "pi/vendor/cheap", [effortKey]: "low" };

test("search preserves nested model IDs, friendly names, and excludes unavailable or unselectable options", () => {
  assert.deepEqual(slotChoices("default", "model", {}, models, "CHEAP").map(o => o.id), ["", "pi/vendor/cheap", "other/vendor/cheap"]);
  assert.equal(slotChoices("default", "model", {}, models, "budget")[1].id, "pi/vendor/cheap");
  assert.equal(slotChoices("default", "model", {}, models, "PI/VENDOR/CHEAP")[1].label, "Budget Model");
  assert.equal(slotChoices("default", "model", {}, models, "other/vendor")[1].label, "cheap");
  assert.deepEqual(slotChoices("default", "effort", {}, models).map(o => o.id), [""]);
  assert.deepEqual(slotChoices("default", "effort", {}, models, "", "pi/vendor/cheap").map(o => o.id), ["", "low", "high"]);
  assert.equal(slotChoices("default", "model", {}, models)[0].kind, "default");
  assert.equal(slotChoices("default", "model", {}, models)[0].inheritedLabel, undefined);
  assert.equal(slotChoices("executor", "model", {}, models, "", "pi/vendor/cheap")[0].inheritedLabel, "Budget Model");
  assert.deepEqual(slotChoices("default", "effort", fixed, models)[1], { id: "low", label: "Low", kind: "option" });
  assert.deepEqual(slotChoices("default", "effort", { [modelKey]: "pi/simple" }, models).map(o => o.id), [""]);
});

test("default and role model/effort patches disclose and reset incompatible thinking without mutating other slots", () => {
  assert.deepEqual(patchSlot("default", "model", "", fixed, models), { [modelKey]: null });
  assert.equal(slotChoices("default", "model", fixed, models, "", "pi/simple")[0].unsupportedEffort, "low");
  assert.deepEqual(patchSlot("default", "model", "", fixed, models, "pi/simple"), { [modelKey]: null, [effortKey]: null });
  assert.throws(() => patchSlot("default", "effort", "off", {}, models, "pi/vendor/cheap"), (e: unknown) => e instanceof SlotPatchError && e.code === "unavailable");
  assert.deepEqual(patchSlot("default", "effort", "high", fixed, models), { [effortKey]: "high" });
  assert.equal(slotChoices("default", "model", fixed, models).find(m => m.id === "pi/simple")!.unsupportedEffort, "low");
  assert.deepEqual(patchSlot("default", "model", "pi/simple", fixed, models), { [modelKey]: "pi/simple", [effortKey]: null });
  assert.throws(() => patchSlot("default", "model", "pi/hidden", fixed, models), (e: unknown) => e instanceof SlotPatchError && e.code === "unavailable");

  // Role with its own pinned effort resets to null when default effort is unset.
  const rolePinned = { [slotKey("executor", "model")]: "pi/vendor/cheap", [slotKey("executor", "effort")]: "low" };
  assert.equal(slotChoices("executor", "model", rolePinned, models).find(m => m.id === "pi/vendor/pro")!.unsupportedEffort, "low");
  assert.deepEqual(patchSlot("executor", "model", "pi/vendor/pro", rolePinned, models), {
    [slotKey("executor", "model")]: "pi/vendor/pro",
    [slotKey("executor", "effort")]: null,
  });

  // When default effort is pinned ("low"), picking an incompatible model for a role sets role effort to "@auto" instead of touching default.
  assert.equal(slotChoices("researcher", "model", fixed, models).find(m => m.id === "pi/simple")!.unsupportedEffort, "low");
  assert.deepEqual(patchSlot("researcher", "model", "pi/simple", fixed, models), {
    [slotKey("researcher", "model")]: "pi/simple",
    [slotKey("researcher", "effort")]: autoEffort,
  });

  // Choosing incompatible inherited default effort on a role is rejected; explicit "@auto" succeeds.
  const researcherSimple = { ...fixed, [slotKey("researcher", "model")]: "pi/simple" };
  assert.throws(
    () => patchSlot("researcher", "effort", "", researcherSimple, models),
    (e: unknown) => e instanceof SlotPatchError && e.code === "unsupported-default-effort",
  );
  assert.deepEqual(patchSlot("researcher", "effort", autoEffort, researcherSimple, models), {
    [slotKey("researcher", "effort")]: autoEffort,
  });
  assert.equal(isRoleCustomized("researcher", researcherSimple), true);
  assert.equal(isRoleCustomized("reviewer", researcherSimple), false);
  const reset = resetRolesPatch();
  for (const role of roles) {
    assert.equal(reset[slotKey(role, "model")], null);
    assert.equal(reset[slotKey(role, "effort")], null);
  }
});

test("clearing default effort removes stale @auto role markers and isRoleCustomized ignores residual @auto without swallowing invalid values", () => {
  const withRoleAuto = {
    ...fixed,
    [slotKey("researcher", "effort")]: autoEffort,
    [slotKey("reviewer", "effort")]: "high",
  };
  assert.equal(isRoleCustomized("researcher", withRoleAuto), true);
  assert.deepEqual(patchSlot("default", "effort", "", withRoleAuto, models), {
    [effortKey]: null,
    [slotKey("researcher", "effort")]: null,
  });
  assert.deepEqual(patchSlot("default", "model", "pi/simple", withRoleAuto, models), {
    [modelKey]: "pi/simple",
    [effortKey]: null,
    [slotKey("researcher", "effort")]: null,
  });
  assert.equal(isRoleCustomized("researcher", { [slotKey("researcher", "effort")]: autoEffort }), false);
  assert.equal(isRoleCustomized("researcher", { [slotKey("researcher", "effort")]: "" }), true);
  assert.equal(isRoleCustomized("researcher", { [slotKey("researcher", "effort")]: 42 }), true);
  assert.equal(isRoleCustomized("researcher", { [slotKey("researcher", "model")]: "" }), true);
});

test("childPolicy resolves childLaunch and roleLaunches with independent catalog checks and per-role blocking", async () => {
  const snapshot = async () => ({ entries });
  const root = { provider: "pi", model: "vendor/cheap" };
  const blocked = { blocked: true };

  const baseline = await childPolicy("ultra", {}, root, snapshot);
  const expectedBase = { provider: "pi/vendor/cheap", thinkingOptions: ["low", "high"] };
  assert.deepEqual(baseline, {
    childLaunch: expectedBase,
    roleLaunches: { executor: expectedBase, reviewer: expectedBase, researcher: expectedBase },
  });

  const hetero = await childPolicy("orchestrator+swarm", {
    [slotKey("executor", "model")]: "pi/vendor/cheap",
    [slotKey("executor", "effort")]: "low",
    [slotKey("reviewer", "model")]: "pi/vendor/pro",
    [slotKey("reviewer", "effort")]: "xhigh",
  }, root, snapshot);
  assert.deepEqual(hetero, {
    childLaunch: expectedBase,
    roleLaunches: {
      executor: { provider: "pi/vendor/cheap", thinkingOptions: ["low", "high"], thinkingOptionId: "low" },
      reviewer: { provider: "pi/vendor/pro", thinkingOptions: ["high", "xhigh"], thinkingOptionId: "xhigh" },
      researcher: expectedBase,
    },
  });

  const withAuto = await childPolicy("swarm", {
    ...fixed,
    [slotKey("researcher", "model")]: "pi/simple",
    [slotKey("researcher", "effort")]: autoEffort,
  }, root, snapshot);
  assert.deepEqual(withAuto.roleLaunches?.researcher, { provider: "pi/simple", thinkingOptions: [] });
  assert.deepEqual(withAuto.roleLaunches?.executor, {
    provider: "pi/vendor/cheap", thinkingOptions: ["low", "high"], thinkingOptionId: "low",
  });

  for (const bad of ["vendor/cheap", "pi/hidden", "loading/vendor/cheap", "disabled/vendor/cheap", "", 42]) {
    const partial = await childPolicy("orchestrator", { [slotKey("reviewer", "model")]: bad }, root, snapshot);
    assert.deepEqual(partial.childLaunch, expectedBase);
    assert.deepEqual(partial.roleLaunches?.executor, expectedBase);
    assert.deepEqual(partial.roleLaunches?.researcher, expectedBase);
    assert.deepEqual(partial.roleLaunches?.reviewer, blocked);
  }

  const badEffort = await childPolicy("boost", { [slotKey("reviewer", "effort")]: "off" }, root, snapshot);
  assert.deepEqual(badEffort.roleLaunches?.reviewer, blocked);
  assert.deepEqual(badEffort.roleLaunches?.executor, expectedBase);

  const pinnedOverBlocked = await childPolicy("orchestrator", {
    [modelKey]: "pi/hidden",
    [slotKey("executor", "model")]: "pi/vendor/pro",
    [slotKey("executor", "effort")]: "high",
  }, root, snapshot);
  assert.deepEqual(pinnedOverBlocked.childLaunch, blocked);
  assert.deepEqual(pinnedOverBlocked.roleLaunches?.executor, {
    provider: "pi/vendor/pro", thinkingOptions: ["high", "xhigh"], thinkingOptionId: "high",
  });
  assert.deepEqual(pinnedOverBlocked.roleLaunches?.reviewer, blocked);
  assert.deepEqual(pinnedOverBlocked.roleLaunches?.researcher, blocked);

  const failed = async () => { throw new Error("offline"); };
  assert.deepEqual(await childPolicy("swarm", fixed, root, failed), {
    childLaunch: blocked,
    roleLaunches: { executor: blocked, reviewer: blocked, researcher: blocked },
  });
  assert.deepEqual(await childPolicy("off", fixed, root, failed), {});
  assert.deepEqual(await childPolicy("persistent", fixed, root, failed), {});
});


test("providerOf and loadingProviders isolate enabled loading providers only", () => {
  assert.equal(providerOf("pi/bbbc-gemini/gemini-helium"), "pi");
  assert.equal(providerOf("dsh-pi/deepseek"), "dsh-pi");
  assert.equal(providerOf("no-slash"), undefined);
  assert.equal(providerOf("/leading"), undefined);
  assert.equal(providerOf(undefined), undefined);

  const loading = loadingProviders([
    ready,
    { enabled: true, status: "loading", provider: "opencode" },
    { enabled: false, status: "loading", provider: "disabled-loading" },
    { enabled: true, status: "error", provider: "broken" },
  ]);
  assert.deepEqual([...loading], ["opencode"]);
});

test("childPolicy waits only when a needed provider is loading and cleans up subscriptions", async () => {
  const root = { provider: "pi", model: "vendor/cheap" };
  const expectedBase = { provider: "pi/vendor/cheap", thinkingOptions: ["low", "high"] };

  // Unrelated loading provider does not trigger waiting or subscriptions.
  let subscribed = 0;
  let waited = 0;
  const fast = await childPolicy("ultra", {}, root, {
    snapshot: async () => ({
      entries: [ready, { enabled: true, status: "loading", provider: "opencode" }],
    }),
    subscribe: () => {
      subscribed += 1;
      return () => {};
    },
    waitForReady: async () => {
      waited += 1;
      return { entries: [ready] };
    },
  });
  assert.equal(subscribed, 0);
  assert.equal(waited, 0);
  assert.deepEqual(fast.childLaunch, expectedBase);

  // Needed provider loading resolves via subscribe once it becomes ready (even while another provider stays loading).
  let listener: ((update: { entries: readonly ProviderEntry[]; cwd?: string }) => void) | undefined;
  let unsubscribed = false;
  const loadingPi = { enabled: true, status: "loading", provider: "pi" };
  const pending = childPolicy("ultra", {}, root, {
    snapshot: async () => ({ entries: [loadingPi, { enabled: true, status: "loading", provider: "opencode" }] }),
    subscribe: handler => {
      listener = handler;
      return () => { unsubscribed = true; };
    },
  }, { timeoutMs: 2_000 });

  await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(listener);
  // Different cwd update is ignored.
  listener!({ cwd: "/other", entries: [ready] });
  assert.equal(unsubscribed, false);
  // Matching cwd update with pi ready resolves immediately despite opencode still loading.
  listener!({ entries: [ready, { enabled: true, status: "loading", provider: "opencode" }] });
  const resolved = await pending;
  assert.equal(unsubscribed, true);
  assert.deepEqual(resolved.childLaunch, expectedBase);
  assert.deepEqual(resolved.roleLaunches?.executor, expectedBase);

  // Race-close: provider becomes ready between first snapshot and subscribe.
  let snapCount = 0;
  let raceUnsubscribed = false;
  const raceClosed = await childPolicy("ultra", {}, root, {
    snapshot: async () => {
      snapCount += 1;
      return { entries: [snapCount === 1 ? loadingPi : ready] };
    },
    subscribe: () => () => { raceUnsubscribed = true; },
  }, { timeoutMs: 2_000 });
  assert.equal(snapCount, 2);
  assert.equal(raceUnsubscribed, true);
  assert.deepEqual(raceClosed.childLaunch, expectedBase);

  // Fallback to waitForReady when subscribe is absent; timeout falls back to latest snapshot.
  let fallbackSnaps = 0;
  const viaWait = await childPolicy("ultra", {}, root, {
    snapshot: async () => {
      fallbackSnaps += 1;
      return { entries: [fallbackSnaps === 1 ? loadingPi : ready] };
    },
    waitForReady: async () => { throw new Error("Timed out waiting for providers: opencode"); },
  }, { timeoutMs: 1_000 });
  assert.equal(fallbackSnaps, 2);
  assert.deepEqual(viaWait.childLaunch, expectedBase);

  // AbortSignal exits immediately, unsubscribes, and fails closed only for still-loading slots.
  const ac = new AbortController();
  let abortedUnsub = false;
  const otherReady = { enabled: true, status: "ready", provider: "other", models: [{ id: "vendor/cheap" }] };
  const abortedPromise = childPolicy(
    "orchestrator",
    { [slotKey("executor", "model")]: "other/vendor/cheap" },
    root,
    {
      snapshot: async () => ({ entries: [loadingPi, otherReady] }),
      subscribe: () => () => { abortedUnsub = true; },
    },
    { signal: ac.signal, timeoutMs: 5_000 },
  );
  await new Promise(resolve => setTimeout(resolve, 10));
  ac.abort();
  const aborted = await abortedPromise;
  assert.equal(abortedUnsub, true);
  assert.deepEqual(aborted.childLaunch, { blocked: true });
  assert.deepEqual(aborted.roleLaunches?.executor, { provider: "other/vendor/cheap", thinkingOptions: [] });
  assert.deepEqual(aborted.roleLaunches?.reviewer, { blocked: true });
});


test("snapshotEntries and childPolicy expand Paseo 0.22.4 wire compactSnapshot payloads", async () => {
  const wireSnapshot = {
    entries: [],
    compactSnapshot: {
      entries: [
        {
          provider: "pi",
          enabled: true,
          status: "ready",
          models: [
            { id: "bbbc-gemini/gemini-4-neon", label: "Gemini 4 Neon", thinkingSet: 0 },
            { id: "bbbc-gemini/gemini-helium", label: "Gemini Helium", thinkingSet: 0 },
            { id: "missing-set", label: "Missing Set", thinkingSet: 99 },
          ],
        },
        {
          provider: "opencode",
          status: "loading",
        },
      ],
      thinkingSets: [
        { options: [{ id: "low", label: "Low" }, { id: "high", label: "High" }], defaultOptionId: "low" },
      ],
    },
  };

  const expanded = snapshotEntries(wireSnapshot);
  assert.equal(expanded.length, 2);
  assert.deepEqual([...loadingProviders(expanded)], ["opencode"]);

  const parsed = catalog(expanded);
  assert.deepEqual(parsed.map(m => m.id), [
    "pi/bbbc-gemini/gemini-4-neon",
    "pi/bbbc-gemini/gemini-helium",
    "pi/missing-set",
  ]);
  assert.deepEqual(parsed[0].levels.map(l => l.id), ["low", "high"]);
  assert.deepEqual(parsed[2].levels, []);

  const res = await childPolicy(
    "ultra",
    { [slotKey("executor", "model")]: "pi/bbbc-gemini/gemini-helium", [slotKey("executor", "effort")]: "high" },
    { provider: "pi", model: "bbbc-gemini/gemini-4-neon" },
    { snapshot: async () => wireSnapshot },
  );
  assert.deepEqual(res.childLaunch, {
    provider: "pi/bbbc-gemini/gemini-4-neon",
    thinkingOptions: ["low", "high"],
  });
  assert.deepEqual(res.roleLaunches?.executor, {
    provider: "pi/bbbc-gemini/gemini-helium",
    thinkingOptions: ["low", "high"],
    thinkingOptionId: "high",
  });
});
