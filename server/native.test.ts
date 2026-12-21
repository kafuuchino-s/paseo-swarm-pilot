import assert from "node:assert/strict";
import { it, type TestContext } from "node:test";
import type {
  AgentToolContext, PluginHookAgent, PluginHookContext, PluginHookPayload, PluginHookResult,
  PluginHooks, PluginServerContext, PluginSessionOpenRequest,
} from "@getpaseo/plugin/server";
import contribute from "../index.server.ts";
import { key } from "../shared/pilot";
import { effortKey, modelKey, slotKey } from "../shared/children";

type Hooks = { [K in keyof PluginHooks]?: (event: PluginHookPayload<K>, ctx: PluginHookContext) => Promise<PluginHookResult<K>> };
const capabilities = { tools: true, disabledTools: [], appendSystemPrompt: true, mcpServers: false };

// Only the host is simulated. Keep the tool's open-time metadata stale on purpose:
// the same tools must see edits made without reopening the agent or starting a new turn.
async function setup(t: TestContext) {
  const agent: PluginHookAgent = {
    id: "root", workspaceId: "w", parentAgentId: null, provider: "codex", cwd: "/repo", title: null,
    background: false, metadata: { unrelated: 1 },
  };
  const live = { ...structuredClone(agent), model: "vendor/default" as string | null, labels: {}, archivedAt: null };
  const paseo = {
    providers: { snapshot: async () => ({ entries: [
      { provider: "pi", enabled: true, status: "ready", models: [
        { id: "vendor/cheap", thinkingOptions: [{ id: "low" }, { id: "high" }] },
        { id: "vendor/pro", thinkingOptions: [{ id: "high" }, { id: "xhigh" }] },
      ] },
      { provider: "codex", enabled: true, status: "ready", models: [{ id: "vendor/default" }, { id: "next" }] },
    ] }) },
    agents: { ref(id: string) {
      assert.equal(id, agent.id);
      return {
        refresh: async () => ({ agent: structuredClone(live) }),
      };
    } },
  } as unknown as PluginHookContext["paseo"];
  const ctx: AgentToolContext = { agent, paseo, signal: new AbortController().signal,
    notifications: { send: async () => assert.fail("unexpected notification") } };
  const hooks: Hooks = {};
  const close = contribute({
    addHook<K extends keyof Hooks>(name: K, handler: Hooks[K]) {
      assert.ok(!(name in hooks));
      hooks[name] = handler;
      return () => { delete hooks[name]; };
    },
  } as unknown as PluginServerContext);
  t.after(async () => { await close(); assert.deepEqual(Object.keys(hooks), []); });
  assert.deepEqual(Object.keys(hooks), ["agent.open.before"]);
  async function open(extra: Partial<PluginSessionOpenRequest> = {}) {
    const request: PluginSessionOpenRequest = {
      agentId: agent.id, workspaceId: agent.workspaceId, provider: agent.provider, cwd: agent.cwd, title: null,
      reason: "create", purpose: "interactive", background: false, labels: {}, metadata: structuredClone(live.metadata),
      capabilities, env: { EXISTING: "1" }, tools: [], mcpServers: {}, appendSystemPrompt: ["existing"], ...extra,
    };
    return await hooks["agent.open.before"]!({ request }, ctx) ?? request;
  }
  const launch = await open();
  async function policy() {
    const [tool] = launch.tools;
    const result = await tool.execute(tool.input.parse({}), ctx);
    if (result.isError) throw new Error(result.text);
    return result.structuredContent as Record<string, unknown>;
  }
  return { ctx, live, launch, open, policy };
}

it("only adds one read-only tool and prompt, leaving other open settings intact", async t => {
  const { launch } = await setup(t);
  assert.deepEqual(launch.tools.map(tool => tool.name), ["pilot_policy"]);
  assert.deepEqual(launch.env, { EXISTING: "1" });
  assert.deepEqual(launch.mcpServers, {});
  assert.equal(launch.appendSystemPrompt?.[0], "existing");
  assert.match(launch.appendSystemPrompt!.slice(1).join("\n"), /pilot_policy/);
});

it("skips background, history, detached and child sessions and respects disabled tools", async t => {
  const { open } = await setup(t);
  for (const extra of [
    { background: true }, { purpose: "history" }, { workspaceId: null }, { labels: { "paseo.parent-agent-id": "parent" } },
  ] satisfies Partial<PluginSessionOpenRequest>[]) {
    const launch = await open(extra);
    assert.deepEqual(launch.tools, []);
    assert.deepEqual(launch.appendSystemPrompt, ["existing"]);
  }
  for (const caps of [{ tools: false }, { disabledTools: ["pilot_policy"] }, { appendSystemPrompt: false }]) {
    const blocked = await open({ capabilities: { ...capabilities, ...caps } });
    assert.deepEqual(blocked.tools, []);
    assert.deepEqual(blocked.appendSystemPrompt, ["existing"]);
  }
});

it("reads only valid string strategy and returns roleLaunches when delegating", async t => {
  const { live, policy } = await setup(t);
  assert.equal((await policy()).strategy, "off");
  live.metadata[key] = { mode: "ultra" };
  assert.equal((await policy()).strategy, "off");

  live.metadata[key] = "smart";
  const current = await policy();
  assert.deepEqual(Object.keys(current).sort(), ["childLaunch", "instructions", "roleLaunches", "strategy"]);
  assert.equal(current.strategy, "smart");
  assert.match(String(current.instructions), /Smart:/);

  live.metadata[key] = "persistent";
  const local = await policy();
  assert.deepEqual(Object.keys(local).sort(), ["instructions", "strategy"]);
  assert.match(String(local.instructions), /do not delegate/);

  delete live.metadata[key];
  assert.equal((await policy()).strategy, "off");
});

it("rejects action input, other callers, archived and reparented agents", async t => {
  const { ctx, policy, live, launch } = await setup(t);
  assert.throws(() => launch.tools[0].input.parse({ action: "configure" }));
  ctx.agent.parentAgentId = "other";
  await assert.rejects(policy, /main.*session/i);
  ctx.agent.parentAgentId = null;
  Object.assign(live, { archivedAt: "yesterday" });
  await assert.rejects(policy, /main.*session/i);
  live.archivedAt = null;
  live.labels = { "paseo.parent-agent-id": "other" };
  await assert.rejects(policy, /main.*session/i);
});

it("follows live model changes and resolves hot role overrides independently without reopening", async t => {
  const { live, policy } = await setup(t);
  const metadata = live.metadata;
  metadata[key] = "orchestrator+swarm";

  const initial = await policy();
  const base = { provider: "codex/vendor/default", thinkingOptions: [] };
  assert.deepEqual(initial.childLaunch, base);
  assert.deepEqual(initial.roleLaunches, { executor: base, reviewer: base, researcher: base });

  live.model = "next";
  const moved = await policy();
  const next = { provider: "codex/next", thinkingOptions: [] };
  assert.deepEqual(moved.childLaunch, next);
  assert.deepEqual(moved.roleLaunches, { executor: next, reviewer: next, researcher: next });

  // Configure executor and reviewer roles hot; researcher stays on baseline.
  metadata[slotKey("executor", "model")] = "pi/vendor/cheap";
  metadata[slotKey("executor", "effort")] = "low";
  metadata[slotKey("reviewer", "model")] = "pi/vendor/pro";
  metadata[slotKey("reviewer", "effort")] = "xhigh";
  const rolesActive = await policy();
  assert.deepEqual(rolesActive.childLaunch, next);
  assert.deepEqual(rolesActive.roleLaunches, {
    executor: { provider: "pi/vendor/cheap", thinkingOptions: ["low", "high"], thinkingOptionId: "low" },
    reviewer: { provider: "pi/vendor/pro", thinkingOptions: ["high", "xhigh"], thinkingOptionId: "xhigh" },
    researcher: next,
  });
  assert.equal(live.provider, "codex");

  // Break only reviewer; executor and researcher stay unblocked.
  metadata[slotKey("reviewer", "effort")] = "missing";
  const partial = await policy();
  assert.deepEqual((partial.roleLaunches as Record<string, unknown>).reviewer, { blocked: true });
  assert.deepEqual((partial.roleLaunches as Record<string, unknown>).executor, {
    provider: "pi/vendor/cheap", thinkingOptions: ["low", "high"], thinkingOptionId: "low",
  });
  assert.deepEqual((partial.roleLaunches as Record<string, unknown>).researcher, next);

  // Pin default child model and clear main model.
  metadata[modelKey] = "pi/vendor/cheap";
  metadata[effortKey] = "high";
  live.model = null;
  const pinnedDefault = await policy();
  assert.deepEqual(pinnedDefault.childLaunch, {
    provider: "pi/vendor/cheap", thinkingOptions: ["low", "high"], thinkingOptionId: "high",
  });
  assert.deepEqual((pinnedDefault.roleLaunches as Record<string, unknown>).researcher, {
    provider: "pi/vendor/cheap", thinkingOptions: ["low", "high"], thinkingOptionId: "high",
  });
});
