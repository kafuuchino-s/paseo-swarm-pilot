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

test("Paseo registers just the draft selector and live strategy pill after reload", () => {
  const contribute = loadClient();
  const items = new Set<string>(), pills = new Set<string>();
  // Paseo v0.21.1 packages/app/src/plugins/evaluate.ts: requireId and addComposerItem.
  const register = (ids: Set<string>) => ({ id, Component }: { id: string; Component: unknown }) => {
    assert.match(id, /^[a-z][a-z0-9-]*$/, `Invalid composer item id: ${id}`);
    assert.ok(!ids.has(id), `Duplicate composer item: ${id}`);
    assert.equal(typeof Component, "function");
    ids.add(id);
    return () => { ids.delete(id); };
  };
  const client = {
    addComposerItem: register(items), addComposerPillItem: register(pills),
  } as unknown as PluginClientContext;
  for (let i = 0; i < 2; i++) {
    const cleanup = contribute(client);
    assert.deepEqual([...items], ["pilot-mode"]);
    assert.deepEqual([...pills], ["pilot"]);
    cleanup();
    assert.equal(items.size + pills.size, 0);
  }
});

