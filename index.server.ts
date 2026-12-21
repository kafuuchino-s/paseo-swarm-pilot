import { defineAgentTool, type PluginServerContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import { key, selection } from "./shared/pilot";
import { childPolicy } from "./server/children";
import { instructions, policyPrompt } from "./server/policy";

const parent = "paseo.parent-agent-id";

export default function contribute(server: PluginServerContext) {
  return server.addHook("agent.open.before", async ({ request: r }) => {
    const caps = r.capabilities;
    if (!r.provider || !r.workspaceId || r.purpose !== "interactive" || r.background || r.labels[parent] ||
        !caps.appendSystemPrompt || !caps.tools || caps.disabledTools.includes("pilot_policy")) return;

    const policy = defineAgentTool({
      name: "pilot_policy", description: "Read this conversation's current collaboration strategy. No actions.",
      input: z.strictObject({}),
      async execute(_, { agent, paseo }) {
        if (agent.id !== r.agentId || agent.workspaceId !== r.workspaceId || agent.provider !== r.provider ||
            agent.parentAgentId || agent.background) throw new Error("Main interactive session only.");
        // Metadata can change after launch. A refresh reads without reopening the session.
        const live = (await paseo.agents.ref(agent.id).refresh())?.agent;
        if (!live || live.id !== agent.id || live.workspaceId !== agent.workspaceId || live.provider !== agent.provider ||
            live.archivedAt || live.background || live.labels?.[parent]) {
          throw new Error("Unable to verify the main session; ignore previous Pilot guidance.");
        }
        const strategy = selection(live.metadata?.[key]);
        const child = await childPolicy(strategy, live.metadata ?? {}, live, () => paseo.providers.snapshot());
        return { structuredContent: { strategy, ...child, instructions: instructions(strategy) } };
      },
    });
    return { ...r, tools: [...r.tools, policy], appendSystemPrompt: [...(r.appendSystemPrompt ?? []), policyPrompt] };
  });
}
