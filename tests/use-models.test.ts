import assert from "node:assert/strict";
import test from "node:test";
import {
  observeModelCatalog, type CatalogUpdate, type ClientProviderSnapshot,
} from "../client/use-models";

const piReady = {
  enabled: true,
  status: "ready",
  provider: "pi",
  models: [{ id: "bbbc-gemini/gemini-helium", label: "Gemini Helium", thinkingOptions: [{ id: "high", label: "High" }] }],
};
const piLoading = { enabled: true, status: "loading", provider: "pi" };
const dshReady = {
  enabled: true,
  status: "ready",
  provider: "dsh-pi",
  models: [{ id: "deepseek-v4", label: "DeepSeek V4" }],
};

test("observeModelCatalog tracks loading providers and auto-updates on providers_snapshot_update", async () => {
  const states: CatalogUpdate[] = [];
  let listener: ((update: ClientProviderSnapshot) => void) | undefined;
  let unsubscribed = false;

  const stop = observeModelCatalog({
    snapshot: async () => ({ entries: [piLoading, dshReady] }),
    subscribe: handler => {
      listener = handler;
      return () => { unsubscribed = true; };
    },
  }, state => states.push(state));

  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(states.length, 1);
  assert.deepEqual([...states[0].loading], ["pi"]);
  assert.deepEqual(states[0].models?.map(m => m.id), ["dsh-pi/deepseek-v4"]);
  assert.equal(states[0].failed, false);

  // Mismatched cwd update is ignored.
  listener!({ cwd: "/other", entries: [piReady, dshReady] });
  assert.equal(states.length, 1);

  // Matching global update clears loading and populates Gemini Helium.
  listener!({ entries: [piReady, dshReady] });
  assert.equal(states.length, 2);
  assert.deepEqual([...states[1].loading], []);
  assert.deepEqual(states[1].models?.map(m => m.id), ["pi/bbbc-gemini/gemini-helium", "dsh-pi/deepseek-v4"]);

  // Background refresh later transitions pi back to loading and then ready cleanly.
  listener!({ entries: [piLoading, dshReady] });
  assert.deepEqual([...states[2].loading], ["pi"]);
  listener!({ entries: [piReady, dshReady] });
  assert.deepEqual([...states[3].loading], []);

  stop();
  assert.equal(unsubscribed, true);
  // Late updates after stop are ignored.
  listener!({ entries: [piLoading] });
  assert.equal(states.length, 4);
});

test("observeModelCatalog preserves updates arriving before snapshot settles", async () => {
  const states: CatalogUpdate[] = [];
  let resolveSnapshot!: (snap: ClientProviderSnapshot) => void;
  let listener: ((update: ClientProviderSnapshot) => void) | undefined;

  const stop = observeModelCatalog({
    snapshot: () => new Promise(resolve => { resolveSnapshot = resolve; }),
    subscribe: handler => {
      listener = handler;
      return () => {};
    },
  }, state => states.push(state));

  assert.ok(listener);
  // Newer update arrives while initial snapshot RPC is still in flight.
  listener!({ entries: [piReady, dshReady] });
  assert.equal(states.length, 0);

  // Stale initial snapshot resolves with pi still loading; buffered update wins.
  resolveSnapshot({ entries: [piLoading, dshReady] });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(states.length, 1);
  assert.deepEqual([...states[0].loading], []);
  assert.deepEqual(states[0].models?.map(m => m.id), ["pi/bbbc-gemini/gemini-helium", "dsh-pi/deepseek-v4"]);
  stop();
});

test("observeModelCatalog falls back to waitForReady without subscribe and recovers from snapshot errors", async () => {
  const states: CatalogUpdate[] = [];
  let waitCalls = 0;

  const stopWait = observeModelCatalog({
    snapshot: async () => ({ entries: [piLoading, dshReady] }),
    waitForReady: async () => {
      waitCalls += 1;
      return { entries: [piReady, dshReady] };
    },
  }, state => states.push(state));

  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(waitCalls, 1);
  assert.equal(states.length, 2);
  assert.deepEqual([...states[0].loading], ["pi"]);
  assert.deepEqual([...states[1].loading], []);
  assert.deepEqual(states[1].models?.map(m => m.id), ["pi/bbbc-gemini/gemini-helium", "dsh-pi/deepseek-v4"]);
  stopWait();

  // Snapshot error marks failed, then a later global update recovers automatically.
  const errStates: CatalogUpdate[] = [];
  let errListener: ((update: ClientProviderSnapshot) => void) | undefined;
  const stopErr = observeModelCatalog({
    snapshot: async () => { throw new Error("temporary disconnect"); },
    subscribe: handler => {
      errListener = handler;
      return () => {};
    },
  }, state => errStates.push(state));

  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(errStates.length, 1);
  assert.equal(errStates[0].failed, true);

  errListener!({ entries: [piReady] });
  assert.equal(errStates.length, 2);
  assert.equal(errStates[1].failed, false);
  assert.deepEqual(errStates[1].models?.map(m => m.id), ["pi/bbbc-gemini/gemini-helium"]);
  stopErr();
});


test("observeModelCatalog expands Paseo 0.22.4 wire compactSnapshot payloads on snapshot and subscribe updates", async () => {
  const states: CatalogUpdate[] = [];
  let listener: ((update: ClientProviderSnapshot) => void) | undefined;

  const stop = observeModelCatalog({
    snapshot: async () => ({
      entries: [],
      compactSnapshot: {
        entries: [
          { provider: "pi", enabled: true, status: "loading" },
          {
            provider: "dsh-pi",
            enabled: true,
            status: "ready",
            models: [{ id: "deepseek-v4", label: "DeepSeek V4", thinkingSet: 0 }],
          },
        ],
        thinkingSets: [{ options: [{ id: "medium", label: "Medium" }] }],
      },
    }),
    subscribe: handler => {
      listener = handler;
      return () => {};
    },
  }, state => states.push(state));

  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(states.length, 1);
  assert.deepEqual([...states[0].loading], ["pi"]);
  assert.deepEqual(states[0].models?.map(m => m.id), ["dsh-pi/deepseek-v4"]);
  assert.deepEqual(states[0].models?.[0].levels.map(l => l.id), ["medium"]);

  listener!({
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
          ],
        },
        {
          provider: "dsh-pi",
          enabled: true,
          status: "ready",
          models: [{ id: "deepseek-v4", label: "DeepSeek V4" }],
        },
      ],
      thinkingSets: [{ options: [{ id: "low", label: "Low" }, { id: "high", label: "High" }] }],
    },
  });

  assert.equal(states.length, 2);
  assert.deepEqual([...states[1].loading], []);
  assert.deepEqual(states[1].models?.map(m => m.id), [
    "pi/bbbc-gemini/gemini-4-neon",
    "pi/bbbc-gemini/gemini-helium",
    "dsh-pi/deepseek-v4",
  ]);
  assert.deepEqual(states[1].models?.[1].levels.map(l => l.id), ["low", "high"]);
  stop();
});
