import assert from "node:assert/strict";
import Module, { createRequire } from "node:module";
import { test } from "node:test";
import type { PluginClientContext } from "@getpaseo/plugin/client";

// Exercise the real client entry without rendering native components in Node.
function loadClient() {
  const require = createRequire(import.meta.url);
  const native = require.resolve("react-native");
  const previous = require.cache[native];
  require.cache[native] = new Module(native);
  try {
    const contribute = (require("../index.client.tsx") as typeof import("../index.client")).default;
    return contribute;
  } finally {
    if (previous) require.cache[native] = previous;
    else delete require.cache[native];
  }
}

test("Paseo registers the draft selector, live strategy pill, and settings screen after reload", () => {
  const contribute = loadClient();
  const items = new Set<string>(), pills = new Set<string>(), screens = new Set<string>();
  // Paseo v0.21.1 packages/app/src/plugins/evaluate.ts: requireId and addComposerItem / addSettingsScreen.
  const register = (ids: Set<string>) => ({ id, Component }: { id: string; Component: unknown }) => {
    assert.match(id, /^[a-z][a-z0-9-]*$/, `Invalid contribution id: ${id}`);
    assert.ok(!ids.has(id), `Duplicate contribution: ${id}`);
    assert.equal(typeof Component, "function");
    ids.add(id);
    return () => { ids.delete(id); };
  };
  const client = {
    addComposerItem: register(items),
    addComposerPillItem: register(pills),
    addSettingsScreen: register(screens),
  } as unknown as PluginClientContext;
  for (let i = 0; i < 2; i++) {
    const cleanup = contribute(client);
    assert.deepEqual([...items], ["pilot-mode"]);
    assert.deepEqual([...pills], ["pilot"]);
    assert.deepEqual([...screens], ["defaults"]);
    cleanup();
    assert.equal(items.size + pills.size + screens.size, 0);
  }
});

