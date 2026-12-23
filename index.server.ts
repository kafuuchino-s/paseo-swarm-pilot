import { defineAgentTool, type PluginServerContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import { key, selection } from "./shared/pilot";
import { defaultsSettings, emptyDefaults, mergeDefaults } from "./shared/settings";
import { childPolicy } from "./server/children";
import { instructions, policyPrompt } from "./server/policy";

const parent = "paseo.parent-agent-id";

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(defaultsSettings);

  return server.addHook("agent.open.before", async ({ request: r }) => {
    const caps = r.capabilities;
    if (!r.provider || !r.workspaceId || r.purpose !== "interactive" || r.background || r.labels[parent] ||
        !caps.appendSystemPrompt || !caps.tools || caps.disabledTools.includes("pilot_policy")) return;

    const policy = defineAgentTool({
      name: "pilot_policy", description: "Read this conversation's current collaboration strategy. No actions.",
      input: z.strictObject({}),
      async execute(_, { agent, paseo, signal }) {
        if (agent.id !== r.agentId || agent.workspaceId !== r.workspaceId || agent.provider !== r.provider ||
            agent.parentAgentId || agent.background) throw new Error("Main interactive session only.");
        // Metadata and host defaults can change after launch. Refresh reads without reopening the session.
        const [refreshed, stored] = await Promise.all([
          paseo.agents.ref(agent.id).refresh(),
          settings.read().catch(() => null),
        ]);
        const live = refreshed?.agent;
        if (!live || live.id !== agent.id || live.workspaceId !== agent.workspaceId || live.provider !== agent.provider ||
            live.archivedAt || live.background || live.labels?.[parent]) {
          throw new Error("Unable to verify the main session; ignore previous Pilot guidance.");
        }
        const defaults = stored?.status === "ready" ? stored.values : emptyDefaults;
        const strategy = selection(live.metadata?.[key], defaults.strategy);
        const metadata = mergeDefaults(live.metadata ?? {}, defaults);
        const child = await childPolicy(strategy, metadata, live, paseo.providers, { signal });
        return { structuredContent: { strategy, ...child, instructions: instructions(strategy) } };
      },
    });
    return { ...r, tools: [...r.tools, policy], appendSystemPrompt: [...(r.appendSystemPrompt ?? []), policyPrompt] };
  });
}
