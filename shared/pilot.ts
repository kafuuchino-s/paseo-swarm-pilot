import { z } from "zod";

export const key = "swarm-pilot.config";
export const strategySchema = z.enum(["off", "smart", "ultra", "persistent", "orchestrator", "swarm", "orchestrator+swarm", "boost"]);
export type Strategy = z.infer<typeof strategySchema>;

export function selection(value: unknown, fallback: Strategy = "off"): Strategy {
  if (value == null) return fallback;
  return typeof value === "string" ? strategySchema.safeParse(value).data ?? "off" : "off";
}
